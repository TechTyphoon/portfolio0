// Checks the built site the way a crawler sees it: metadata, canonicals, structured data, links,
// link-preview images, robots.txt and sitemap.xml. Builds into a temp folder. Run: npm test
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, existsSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { PAGE_IDS } from "../js/analytics-core.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const ORIGIN = "https://www.techtyphoon.me";
const NOINDEX = new Set(["/404", "/privacy"]);
let dist;
const pages = []; // { route, file, doc }

before(async () => {
  dist = mkdtempSync(join(tmpdir(), "tt-site-"));
  const saved = process.env.VITE_GA_MEASUREMENT_ID;
  delete process.env.VITE_GA_MEASUREMENT_ID;
  try {
    await build({ root: ROOT, logLevel: "silent", build: { outDir: dist, emptyOutDir: true } });
  } finally {
    if (saved !== undefined) process.env.VITE_GA_MEASUREMENT_ID = saved;
  }
  const files = readdirSync(dist).filter((f) => f.endsWith(".html"))
    .concat(readdirSync(join(dist, "blog")).filter((f) => f.endsWith(".html")).map((f) => "blog/" + f));
  for (const file of files) {
    const route = file === "index.html" ? "/" : "/" + file.replace(/\.html$/, "");
    pages.push({ route, file, doc: new JSDOM(readFileSync(join(dist, file), "utf8")).window.document });
  }
});
after(() => rmSync(dist, { recursive: true, force: true }));

const meta = (doc, attr, key) => doc.querySelector(`meta[${attr}="${key}"]`)?.getAttribute("content") ?? null;
const indexable = () => pages.filter((p) => !NOINDEX.has(p.route));

// Width and height from a JPEG's start-of-frame marker, or a PNG's header.
function imageSize(path) {
  const b = readFileSync(path);
  if (b[0] === 0x89 && b.toString("ascii", 1, 4) === "PNG") return [b.readUInt32BE(16), b.readUInt32BE(20)];
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const marker = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return null;
}

// The file Vercel serves for an internal path (cleanUrls on), or null.
function resolveLocal(path) {
  const p = decodeURI(path.split("#")[0].split("?")[0]);
  if (p === "/") return join(dist, "index.html");
  for (const candidate of [join(dist, p), join(dist, p + ".html")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

test("the build has every page and each one has an analytics page ID", () => {
  assert.ok(pages.length >= 23, `only ${pages.length} pages built`);
  for (const p of pages) assert.ok(PAGE_IDS[p.route], `${p.route} has no entry in PAGE_IDS`);
  for (const route of Object.keys(PAGE_IDS)) assert.ok(pages.some((p) => p.route === route), `PAGE_IDS lists ${route}, which isn't built`);
});

test("each indexable page has one H1 and its own title and description", () => {
  const titles = new Map();
  const descs = new Map();
  for (const { route, doc } of pages) {
    assert.equal(doc.querySelectorAll("h1").length, 1, `${route}: needs exactly one h1`);
    const title = doc.title.trim();
    const desc = meta(doc, "name", "description");
    assert.ok(title.length > 0 && title.length <= 160, `${route}: title`);
    assert.ok(desc, `${route}: description`);
    if (NOINDEX.has(route)) continue;
    assert.ok(desc.length >= 50 && desc.length <= 300, `${route}: description length ${desc.length}`);
    assert.ok(!titles.has(title), `${route}: same title as ${titles.get(title)}`);
    assert.ok(!descs.has(desc), `${route}: same description as ${descs.get(desc)}`);
    titles.set(title, route);
    descs.set(desc, route);
  }
});

test("canonicals point at the www clean URL, and only 404 and privacy are noindex", () => {
  for (const { route, doc } of pages) {
    const robots = meta(doc, "name", "robots") || "";
    const canonical = doc.querySelector('link[rel="canonical"]')?.href ?? null;
    if (NOINDEX.has(route)) {
      assert.match(robots, /noindex/, `${route} should be noindex`);
      assert.equal(canonical, null, `${route} should not declare a canonical`);
      continue;
    }
    assert.doesNotMatch(robots, /noindex|none/, `${route} must stay indexable`);
    assert.equal(canonical, ORIGIN + route, `${route}: canonical`);
    assert.equal(meta(doc, "property", "og:url"), ORIGIN + route, `${route}: og:url`);
  }
});

test("link previews: title, description and an image that exists at the stated size", () => {
  for (const { route, doc } of indexable()) {
    for (const k of ["og:title", "og:description", "og:image", "og:type"]) assert.ok(meta(doc, "property", k), `${route}: ${k}`);
    for (const k of ["twitter:card", "twitter:title", "twitter:description", "twitter:image"]) assert.ok(meta(doc, "name", k), `${route}: ${k}`);
    const img = meta(doc, "property", "og:image");
    assert.ok(img.startsWith(ORIGIN + "/"), `${route}: og:image must be absolute on the site`);
    const file = resolveLocal(img.slice(ORIGIN.length));
    assert.ok(file, `${route}: og:image ${img} is not in the build`);
    const w = meta(doc, "property", "og:image:width");
    const h = meta(doc, "property", "og:image:height");
    if (w || h) assert.deepEqual(imageSize(file), [Number(w), Number(h)], `${route}: og:image size`);
    assert.equal(meta(doc, "name", "twitter:image"), img, `${route}: twitter:image should match og:image`);
  }
});

test("post dates carry a time and time zone, and match the date shown", () => {
  for (const { route, doc } of pages.filter((p) => p.route.startsWith("/blog/"))) {
    const post = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).find((d) => d["@type"] === "BlogPosting");
    for (const d of [post.datePublished, post.dateModified]) assert.match(d, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d[+-]\d\d:\d\d$/, route);
    assert.equal(post.datePublished.slice(0, 10), doc.querySelector(".byline time").getAttribute("datetime"), route);
  }
});

test("structured data parses, and breadcrumbs end at the page itself", () => {
  for (const { route, doc } of pages) {
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      let data;
      assert.doesNotThrow(() => { data = JSON.parse(s.textContent); }, `${route}: invalid JSON-LD`);
      assert.equal(data["@context"], "https://schema.org", `${route}: @context`);
      if (data["@type"] === "BreadcrumbList") {
        const items = data.itemListElement;
        items.forEach((it, i) => assert.equal(it.position, i + 1, `${route}: breadcrumb positions`));
        assert.equal(items[items.length - 1].item, ORIGIN + route, `${route}: last breadcrumb`);
        assert.equal(items[items.length - 1].name, doc.querySelector("h1").textContent.trim(), `${route}: breadcrumb name matches the h1`);
        const visible = doc.querySelector(".page-head .label a");
        assert.equal(items[1].item, ORIGIN + visible.getAttribute("href"), `${route}: breadcrumb matches the visible one`);
      }
    }
  }
});

test("every internal link and image resolves, and none uses a .html URL", () => {
  for (const { route, doc } of pages) {
    for (const a of doc.querySelectorAll("a[href]")) {
      const href = a.getAttribute("href");
      if (href.startsWith("#")) {
        if (href.length > 1) assert.ok(doc.getElementById(href.slice(1)), `${route}: missing anchor ${href}`);
        continue;
      }
      if (!href.startsWith("/")) continue;
      assert.doesNotMatch(href, /\.html(#|$)/, `${route}: ${href} uses .html`);
      assert.ok(resolveLocal(href), `${route}: broken link ${href}`);
    }
    for (const img of doc.querySelectorAll("img[src]")) {
      const src = img.getAttribute("src");
      if (src.startsWith("/")) assert.ok(resolveLocal(src), `${route}: missing image ${src}`);
    }
  }
});

test("case studies and their write-ups link to each other", () => {
  const links = (route) => [...pages.find((p) => p.route === route).doc.querySelectorAll("main a[href]")].map((a) => a.getAttribute("href"));
  assert.ok(links("/project").includes("/blog/pdf-redaction"));
  assert.ok(links("/blog/pdf-redaction").includes("/project"));
  assert.ok(links("/project2").includes("/blog/ai-news-ranking"));
  assert.ok(links("/blog/ai-news-ranking").includes("/project2"));
});

test("every indexable page is reachable from the homepage by plain links", () => {
  const seen = new Set(["/"]);
  const queue = ["/"];
  while (queue.length) {
    const next = queue.shift();
    const page = pages.find((p) => p.route === next);
    if (!page) continue;
    for (const a of page.doc.querySelectorAll("a[href^='/']")) {
      const r = a.getAttribute("href").split("#")[0] || "/";
      if (!seen.has(r)) { seen.add(r); queue.push(r); }
    }
  }
  for (const { route } of indexable()) assert.ok(seen.has(route), `${route} is not linked from anywhere reachable`);
});

test("sitemap.xml lists exactly the indexable canonical pages, and robots.txt points to it", () => {
  const xml = readFileSync(join(dist, "sitemap.xml"), "utf8");
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]).sort();
  const expected = indexable().map((p) => ORIGIN + p.route).sort();
  assert.deepEqual(locs, expected);
  for (const m of xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) assert.match(m[1], /^\d{4}-\d{2}-\d{2}$/);
  const robots = readFileSync(join(dist, "robots.txt"), "utf8");
  assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
  assert.match(robots, /\nSitemap: https:\/\/www\.techtyphoon\.me\/sitemap\.xml\n$/);
  assert.doesNotMatch(robots, /Disallow:\s*\/\s*$/m);
});

test("vercel.json keeps clean URLs and marks 404 and privacy noindex", () => {
  const v = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));
  assert.equal(v.cleanUrls, true);
  assert.equal(v.trailingSlash, false);
  const h = v.headers.find((x) => x.source === "/(404|privacy)");
  assert.deepEqual(h.headers, [{ key: "X-Robots-Tag", value: "noindex" }]);
});

test("headings never skip a level", () => {
  for (const { route, doc } of pages) {
    let last = 0;
    for (const h of doc.querySelectorAll("h1,h2,h3,h4")) {
      const level = Number(h.tagName[1]);
      assert.ok(level <= last + 1, `${route}: "${h.textContent.trim().slice(0, 40)}" jumps from h${last} to h${level}`);
      last = level;
    }
  }
});

test("areas that scroll sideways can be reached with the keyboard and have their own names", () => {
  for (const { route, doc } of pages) {
    const names = new Set();
    for (const el of doc.querySelectorAll(".table-wrap, .tlg-scroll")) {
      assert.equal(el.getAttribute("tabindex"), "0", `${route}: scroll area without tabindex`);
      assert.equal(el.getAttribute("role"), "region", `${route}: scroll area without a role`);
      const name = el.getAttribute("aria-label");
      assert.ok(name && !names.has(name), `${route}: scroll area name "${name}" is missing or repeated`);
      names.add(name);
    }
    for (const pre of doc.querySelectorAll(".post pre")) assert.equal(pre.getAttribute("tabindex"), "0", `${route}: pre without tabindex`);
  }
});

test("fonts, icons and responsive images are all served from this site", () => {
  for (const { route, doc } of pages) {
    const html = doc.documentElement.outerHTML;
    assert.doesNotMatch(html, /fonts\.(googleapis|gstatic)\.com/, `${route}: still asks Google for fonts`);
    for (const l of doc.querySelectorAll('link[rel="preload"], link[rel="icon"], link[rel="apple-touch-icon"]')) {
      assert.ok(resolveLocal(l.getAttribute("href")), `${route}: missing ${l.getAttribute("href")}`);
    }
    for (const img of doc.querySelectorAll("img[srcset]")) {
      for (const part of img.getAttribute("srcset").split(",")) {
        const src = part.trim().split(" ")[0];
        assert.ok(resolveLocal(src), `${route}: missing ${src}`);
      }
    }
    for (const img of doc.querySelectorAll("img")) {
      assert.ok(img.hasAttribute("alt") && img.getAttribute("width") && img.getAttribute("height"), `${route}: ${img.getAttribute("src")} needs alt, width and height`);
    }
  }
  const css = readFileSync(join(ROOT, "css/site.css"), "utf8");
  for (const m of css.matchAll(/url\((\/fonts\/[^)]+)\)/g)) assert.ok(resolveLocal(m[1]), `css: missing ${m[1]}`);
  const [w, h] = imageSize(join(dist, "global/site-icon.png"));
  assert.equal(w, h, "the site icon must be square");
  assert.ok(existsSync(join(dist, "favicon.ico")), "favicon.ico is missing");
});

test("every page states the same job title, and CircuitSaathi lists the founder role", () => {
  for (const { route, doc } of pages) {
    for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) {
      const data = JSON.parse(s.textContent);
      if (data["@id"] === ORIGIN + "/#person" && data.jobTitle) assert.equal(data.jobTitle, "AI Software Engineer", route);
      if (data.name === "CircuitSaathi") {
        assert.ok(data.creator, `${route}: CircuitSaathi must list a creator`);
        assert.match(doc.querySelector("main").textContent, /Founder and developer/, route);
      }
    }
  }
});

test("the homepage names its owner in the text, and search data knows both spellings", () => {
  const { doc } = pages.find((p) => p.route === "/");
  assert.match(doc.querySelector("main").textContent, /Mahendra Reddy \(TechTyphoon\)/);
  const site = [...doc.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent)).find((d) => d["@type"] === "WebSite");
  for (const n of ["TechTyphoon", "Tech Typhoon"]) assert.ok(site.alternateName.includes(n), n);
});

test("vercel.json sends security headers and caches fonts and images", () => {
  const { headers } = JSON.parse(readFileSync(join(ROOT, "vercel.json"), "utf8"));
  const all = headers.find((x) => x.source === "/(.*)").headers.map((h) => h.key);
  for (const k of ["X-Content-Type-Options", "Referrer-Policy", "Permissions-Policy", "Content-Security-Policy"]) assert.ok(all.includes(k), k);
  assert.match(headers.find((x) => x.source === "/fonts/(.*)").headers[0].value, /immutable/);
});
