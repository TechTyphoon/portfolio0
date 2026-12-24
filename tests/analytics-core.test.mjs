// Unit tests for the pure analytics helpers. Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  cleanPath, pageIdFor, pageLocationFor, safeReferrer, sanitizeParams, classifyLink, isConfigured, createDeduper,
} from "../js/analytics-core.js";

test("cleanPath normalises .html, trailing slashes, query and hash", () => {
  assert.equal(cleanPath("/"), "/");
  assert.equal(cleanPath("/index.html"), "/");
  assert.equal(cleanPath("/project2.html"), "/project2");
  assert.equal(cleanPath("/blog/pdf-redaction/"), "/blog/pdf-redaction");
  assert.equal(cleanPath("/contact?utm_source=x#top"), "/contact");
});

test("pageIdFor gives stable IDs and not_found for unknown paths", () => {
  assert.equal(pageIdFor("/"), "home");
  assert.equal(pageIdFor("/project"), "case_snappdf");
  assert.equal(pageIdFor("/blog/ai-news-ranking.html"), "post_ai_news_ranking");
  assert.equal(pageIdFor("/wp-login.php"), "not_found");
});

test("pageLocationFor never carries a query string, hash or unknown path", () => {
  assert.equal(pageLocationFor("/contact?email=me@example.com#x"), "https://www.techtyphoon.me/contact");
  assert.equal(pageLocationFor("/secret-token-abc"), "https://www.techtyphoon.me/404");
});

test("safeReferrer keeps own pages clean and other sites as origin only", () => {
  assert.equal(safeReferrer(""), "");
  assert.equal(safeReferrer("https://www.techtyphoon.me/blog?q=test"), "https://www.techtyphoon.me/blog");
  assert.equal(safeReferrer("https://www.google.com/search?q=mahendra+reddy"), "https://www.google.com");
  assert.equal(safeReferrer("https://mail.example.com/inbox/123?token=abc"), "https://mail.example.com");
  assert.equal(safeReferrer("android-app://com.google.android.gm/"), "");
  assert.equal(safeReferrer("not a url"), "");
});

test("sanitizeParams drops unknown keys and anything that isn't a short lowercase ID", () => {
  const out = sanitizeParams({
    page_id: "home", project_id: "snappdf", method: "email", link_location: "footer",
    email: "someone@example.com", link_url: "https://x.com/TechTyph00n", demo_id: "Bad Value!", page_location: "https://a/b?c",
  });
  assert.deepEqual(out, { page_id: "home", project_id: "snappdf", method: "email", link_location: "footer" });
  assert.deepEqual(sanitizeParams({ method: "x".repeat(41) }), {});
  assert.deepEqual(sanitizeParams(null), {});
});

test("classifyLink maps links to the tracked actions without leaking the target", () => {
  assert.deepEqual(classifyLink("mailto:hello@techtyphoon.me?subject=Hi"), { name: "contact_click", params: { method: "email" } });
  assert.deepEqual(classifyLink("https://www.linkedin.com/in/s-mahendra-reddy/"), { name: "contact_click", params: { method: "linkedin" } });
  assert.deepEqual(classifyLink("https://x.com/TechTyph00n"), { name: "contact_click", params: { method: "x" } });
  assert.deepEqual(classifyLink("https://www.techtyphoon.me/project2"), { name: "case_study_open", params: { project_id: "bharatintel" } });
  assert.deepEqual(classifyLink("https://www.techtyphoon.me/circuitsaathi?ref=card"), { name: "case_study_open", params: { project_id: "circuitsaathi" } });
  assert.deepEqual(classifyLink("https://circuitsaathi.tech/"), { name: "demo_open", params: { demo_id: "circuitsaathi" } });
  assert.deepEqual(classifyLink("https://carousel-studio-taupe.vercel.app"), { name: "demo_open", params: { demo_id: "carousel_studio" } });
  assert.equal(classifyLink("https://www.techtyphoon.me/blog"), null);
  assert.deepEqual(classifyLink("https://github.com/TechTyphoon/snappdf-android"), { name: "proof_open", params: { method: "github" } });
  assert.deepEqual(classifyLink("https://play.google.com/store/apps/details?id=com.techtyphoon.snappdf"), { name: "proof_open", params: { method: "google_play" } });
  assert.deepEqual(classifyLink("https://www.techtyphoon.me/resume/Mahendra-Reddy-Resume.pdf"), { name: "resume_download", params: {} });
  assert.equal(classifyLink("https://gist.github.com/someone"), null);
  assert.equal(classifyLink("https://evil.example/circuitsaathi.tech"), null);
  assert.equal(classifyLink("javascript:alert(1)"), null);
  // local debug: same-site links on localhost count as the site's own
  assert.deepEqual(classifyLink("http://localhost:4173/project", "localhost"), { name: "case_study_open", params: { project_id: "snappdf" } });
  assert.equal(classifyLink("http://localhost:4173/project"), null);
});

test("isConfigured only on a production build, on the www host, with a real GA4 ID", () => {
  const ok = { measurementId: "G-ABC123DEF4", isProdBuild: true, hostname: "www.techtyphoon.me" };
  assert.equal(isConfigured(ok), true);
  assert.equal(isConfigured({ ...ok, isProdBuild: false }), false);
  assert.equal(isConfigured({ ...ok, hostname: "techtyphoon.me" }), false);
  assert.equal(isConfigured({ ...ok, hostname: "localhost" }), false);
  assert.equal(isConfigured({ ...ok, hostname: "portfolio0-git-seo-analytics-techtyphoon.vercel.app" }), false);
  assert.equal(isConfigured({ ...ok, measurementId: "" }), false);
  assert.equal(isConfigured({ ...ok, measurementId: "UA-12345-1" }), false);
});

test("createDeduper drops repeats inside the window only", () => {
  let t = 0;
  const d = createDeduper(1000, () => t);
  assert.equal(d("a"), true);
  t = 500; assert.equal(d("a"), false);
  assert.equal(d("b"), true);
  t = 1600; assert.equal(d("a"), true);
});
