import { defineConfig } from "vite";
import { readdirSync, readFileSync, writeFileSync, existsSync } from "fs";
import { resolve, join } from "path";

const SITE_ORIGIN = "https://www.techtyphoon.me";

// Every page is a plain .html file: the root ones plus everything in blog/.
// New pages are picked up automatically, so they can't be left out of the build.
function htmlInputs() {
  const inputs = {};
  for (const file of readdirSync(__dirname)) {
    if (file.endsWith(".html")) inputs[file.replace(/\.html$/, "")] = resolve(__dirname, file);
  }
  for (const file of readdirSync(resolve(__dirname, "blog"))) {
    if (file.endsWith(".html")) inputs["blog/" + file.replace(/\.html$/, "")] = resolve(__dirname, "blog", file);
  }
  return inputs;
}

// Clean URL Vercel serves for a built file (cleanUrls: true, trailingSlash: false).
function routeFor(relPath) {
  const clean = relPath.replace(/\\/g, "/").replace(/\.html$/, "");
  return clean === "index" ? "/" : "/" + clean;
}

function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, "i"));
  return m ? m[1] : null;
}

function metaContent(html, key, value) {
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
    if ((attr(tag, key) || "").toLowerCase() === value) return attr(tag, "content");
  }
  return null;
}

function canonicalOf(html) {
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) {
    if ((attr(tag, "rel") || "").toLowerCase() === "canonical") return attr(tag, "href");
  }
  return null;
}

// The newest dateModified in the page's own JSON-LD, if it states one.
function lastModifiedOf(html) {
  const dates = [...html.matchAll(/"dateModified"\s*:\s*"(\d{4}-\d{2}-\d{2})/g)].map((m) => m[1]);
  return dates.sort().pop() || null;
}

// A page goes in the sitemap only if it is indexable and canonical to itself.
export function sitemapEntries(distDir) {
  const files = readdirSync(distDir).filter((f) => f.endsWith(".html"));
  if (existsSync(join(distDir, "blog"))) {
    for (const f of readdirSync(join(distDir, "blog"))) if (f.endsWith(".html")) files.push("blog/" + f);
  }
  const entries = [];
  for (const file of files) {
    const html = readFileSync(join(distDir, file), "utf8");
    const route = routeFor(file);
    const url = SITE_ORIGIN + route;
    const robots = (metaContent(html, "name", "robots") || "").toLowerCase();
    if (robots.includes("noindex")) continue;
    if (canonicalOf(html) !== url) continue;
    entries.push({ url, route, lastmod: lastModifiedOf(html) });
  }
  // Home first, then top-level pages, then blog posts, alphabetically inside each group.
  const depth = (r) => (r === "/" ? 0 : r.split("/").length - 1);
  return entries.sort((a, b) => depth(a.route) - depth(b.route) || a.route.localeCompare(b.route));
}

// Writes robots.txt and sitemap.xml from the built pages, so the sitemap can't drift from the site.
function seoFiles() {
  let outDir;
  return {
    name: "techtyphoon-seo-files",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const urls = sitemapEntries(outDir)
        .map((e) => `  <url><loc>${e.url}</loc>${e.lastmod ? `<lastmod>${e.lastmod}</lastmod>` : ""}</url>`)
        .join("\n");
      writeFileSync(
        join(outDir, "sitemap.xml"),
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
      );
      writeFileSync(join(outDir, "robots.txt"), `User-agent: *\nAllow: /\n\nSitemap: ${SITE_ORIGIN}/sitemap.xml\n`);
    },
  };
}

export default defineConfig({
  plugins: [seoFiles()],
  build: {
    rollupOptions: {
      input: htmlInputs(),
    },
  },
});
