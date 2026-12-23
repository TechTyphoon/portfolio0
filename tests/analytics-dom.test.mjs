// End-to-end checks of the built analytics bundle in a simulated browser (jsdom).
// Builds the site twice into temp folders: once with a dummy measurement ID (G-TEST000000) and once without.
// Nothing here talks to the network: jsdom never fetches gtag.js, so no event can reach Google.
// Run: npm test
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";
import { build } from "vite";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const TEST_ID = "G-TEST000000";
const dirs = {};

async function buildInto(measurementId) {
  const outDir = mkdtempSync(join(tmpdir(), "tt-analytics-"));
  const saved = process.env.VITE_GA_MEASUREMENT_ID;
  if (measurementId) process.env.VITE_GA_MEASUREMENT_ID = measurementId;
  else delete process.env.VITE_GA_MEASUREMENT_ID;
  try {
    await build({ root: ROOT, logLevel: "silent", build: { outDir, emptyOutDir: true } });
  } finally {
    if (saved === undefined) delete process.env.VITE_GA_MEASUREMENT_ID; else process.env.VITE_GA_MEASUREMENT_ID = saved;
  }
  return outDir;
}

before(async () => {
  dirs.withId = await buildInto(TEST_ID);
  dirs.noId = await buildInto("");
});
after(() => { for (const d of Object.values(dirs)) rmSync(d, { recursive: true, force: true }); });

const opened = [];
after(() => { for (const w of opened) w.close(); });

function bundleFor(dir) {
  const js = readdirSync(join(dir, "assets")).find((f) => /^main-.*\.js$/.test(f));
  return readFileSync(join(dir, "assets", js), "utf8");
}

/**
 * Open a built page at a URL and run the site's bundle in it.
 * opts: { build: "withId" | "noId", consent, debug, gpc, referrer, sharedStorage, holdTag }
 * gtag.js counts as loaded and started at once, unless holdTag is set; then call w.finishTag().
 */
function open(file, url, opts = {}) {
  const dir = dirs[opts.build || "withId"];
  const html = readFileSync(join(dir, file), "utf8");
  const dom = new JSDOM(html, {
    url, referrer: opts.referrer, runScripts: "outside-only", pretendToBeVisual: true,
    virtualConsole: new VirtualConsole(), // jsdom can't navigate; keep its "not implemented" noise out
  });
  const w = dom.window;
  opened.push(w);
  if (opts.sharedStorage) Object.defineProperty(w, "localStorage", { value: opts.sharedStorage });
  if (opts.consent) w.localStorage.setItem("tt-analytics-consent", opts.consent);
  if (opts.debug) w.localStorage.setItem("tt-analytics-debug", "1");
  if (opts.gpc) Object.defineProperty(w.navigator, "globalPrivacyControl", { value: true });
  w.console.info = () => {};
  const timers = [];
  const setTimer = w.setTimeout.bind(w);
  w.setTimeout = (fn, ms, ...rest) => (ms === 300 ? timers.push(fn) : setTimer(fn, ms, ...rest));
  w.finishTag = () => {
    gtagScript(w)?.dispatchEvent(new w.Event("load"));
    for (const fn of timers.splice(0)) fn();
  };
  if (!opts.holdTag) {
    const append = w.document.head.appendChild.bind(w.document.head);
    w.document.head.appendChild = (el) => { append(el); if (el.dataset?.gtag === "") w.finishTag(); return el; };
  }
  w.eval(`{${bundleFor(dir)}\n}`);
  return w;
}

// JSON round trip: objects made inside jsdom have its own prototypes, which deepEqual treats as different
const plain = (v) => JSON.parse(JSON.stringify(v));
const gtagCalls = (w) => plain((w.dataLayer || []).map((a) => Array.from(a)));
const events = (w) => gtagCalls(w).filter((c) => c[0] === "event").map(([, name, params]) => ({ name, params }));
const named = (w, name) => events(w).filter((e) => e.name === name);
const gtagScript = (w) => w.document.querySelector("script[data-gtag]");
const banner = (w) => w.document.querySelector(".consent");
const click = (w, el, init = {}) => el.dispatchEvent(new w.MouseEvent("click", { bubbles: true, cancelable: true, ...init }));

// Nothing that could identify a person or carry a URL may appear in any event parameter.
function assertClean(w) {
  for (const e of events(w)) {
    for (const [k, v] of Object.entries(e.params)) {
      assert.match(v, /^[a-z0-9_]{1,40}$/, `event ${e.name} ${k} carries a raw value: ${v}`);
    }
  }
}

test("before any choice: banner shown, gtag.js not requested, nothing queued", () => {
  const w = open("index.html", "https://www.techtyphoon.me/");
  assert.ok(banner(w), "banner should show");
  assert.equal(gtagScript(w), null);
  assert.equal(w.dataLayer, undefined);
});

test("No thanks: stored, banner gone, still nothing loaded or sent; no banner next visit", () => {
  const w = open("index.html", "https://www.techtyphoon.me/");
  click(w, banner(w).querySelector('[data-consent="denied"]'));
  assert.equal(w.localStorage.getItem("tt-analytics-consent"), "denied");
  assert.equal(banner(w), null);
  assert.equal(gtagScript(w), null);
  assert.equal(events(w).length, 0);
  const again = open("index.html", "https://www.techtyphoon.me/", { consent: "denied" });
  assert.equal(banner(again), null);
  assert.equal(gtagScript(again), null);
});

test("Allow: loads gtag.js once and sends exactly one clean page_view", () => {
  const w = open("contact.html", "https://www.techtyphoon.me/contact?utm_source=newsletter&email=a%40b.co#top", {
    referrer: "https://www.google.com/search?q=mahendra+reddy",
  });
  assert.equal(gtagScript(w), null, "not before the click");
  click(w, banner(w).querySelector('[data-consent="granted"]'));
  assert.equal(w.localStorage.getItem("tt-analytics-consent"), "granted");
  assert.equal(w.document.querySelectorAll("script[data-gtag]").length, 1);
  assert.match(gtagScript(w).src, /^https:\/\/www\.googletagmanager\.com\/gtag\/js\?id=G-TEST000000$/);

  const consent = gtagCalls(w).find((c) => c[0] === "consent");
  assert.deepEqual(consent[2], { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
  const config = gtagCalls(w).find((c) => c[0] === "config");
  assert.equal(config[1], TEST_ID);
  assert.equal(config[2].send_page_view, false);
  assert.equal(config[2].page_location, "https://www.techtyphoon.me/contact");
  assert.equal(config[2].page_referrer, "https://www.google.com");
  assert.equal(config[2].allow_google_signals, false);
  assert.equal(config[2].allow_ad_personalization_signals, false);

  const views = named(w, "page_view");
  assert.equal(views.length, 1);
  assert.deepEqual(views[0].params, { page_id: "contact" });
  assertClean(w);
});

test("Google's tag stays disabled until it has started, so its own page view can't go out", () => {
  const w = open("contact.html", "https://www.techtyphoon.me/contact?token=secret", { consent: "granted", holdTag: true });
  assert.equal(w["ga-disable-" + TEST_ID], true, "disabled while loading");
  assert.equal(events(w).length, 0, "nothing queued for the tag yet");
  w.finishTag();
  assert.equal(w["ga-disable-" + TEST_ID], false);
  const calls = gtagCalls(w);
  const set = calls.findIndex((c) => c[0] === "set");
  assert.equal(calls[set][1].page_location, "https://www.techtyphoon.me/contact");
  assert.ok(set < calls.findIndex((c) => c[0] === "event"), "clean settings come before the first event");
  assert.deepEqual(named(w, "page_view").map((e) => e.params), [{ page_id: "contact" }]);
});

test("saying no while Google's tag is still loading sends nothing, and yes again sends one page_view", () => {
  const w = open("privacy.html", "https://www.techtyphoon.me/privacy", { consent: "granted", holdTag: true });
  click(w, w.document.querySelector('[data-analytics-settings] [data-consent="denied"]'));
  w.finishTag();
  assert.equal(w["ga-disable-" + TEST_ID], true, "stays disabled");
  assert.equal(events(w).length, 0);
  click(w, w.document.querySelector('[data-analytics-settings] [data-consent="granted"]'));
  assert.equal(w["ga-disable-" + TEST_ID], false);
  assert.equal(named(w, "page_view").length, 1);
});

test("returning visitor who allowed: one page_view per navigation, bfcache restore counts once more", () => {
  const w = open("project.html", "https://www.techtyphoon.me/project", { consent: "granted" });
  assert.equal(banner(w), null);
  assert.equal(named(w, "page_view").length, 1);
  assert.deepEqual(named(w, "page_view")[0].params, { page_id: "case_snappdf" });
  w.dispatchEvent(new w.PageTransitionEvent("pageshow", { persisted: false }));
  assert.equal(named(w, "page_view").length, 1, "a normal pageshow is the same navigation");
  w.dispatchEvent(new w.PageTransitionEvent("pageshow", { persisted: true }));
  assert.equal(named(w, "page_view").length, 2, "a back/forward cache restore is a new navigation");
});

test("running the bundle twice on one page does not double count", () => {
  const w = open("index.html", "https://www.techtyphoon.me/", { consent: "granted" });
  w.eval(`{${bundleFor(dirs.withId)}\n}`);
  assert.equal(named(w, "page_view").length, 1);
  assert.equal(w.document.querySelectorAll("script[data-gtag]").length, 1);
  click(w, w.document.querySelector('.proof a[href="/project2"]'));
  assert.equal(named(w, "case_study_open").length, 1);
});

test("case_study_open, demo_open and contact_click carry IDs only, and double clicks count once", () => {
  const home = open("index.html", "https://www.techtyphoon.me/", { consent: "granted" });
  const card = home.document.querySelector('.proof a[href="/circuitsaathi"]');
  click(home, card);
  click(home, card);
  click(home, home.document.querySelector('.cta a.mail[href^="mailto:hello@techtyphoon.me"]'));
  assert.deepEqual(named(home, "case_study_open").map((e) => e.params), [
    { page_id: "home", project_id: "circuitsaathi", link_location: "card" },
  ]);
  assert.deepEqual(named(home, "contact_click").map((e) => e.params), [
    { page_id: "home", method: "email", link_location: "cta" },
  ]);
  // a middle click opens a new tab: counts, but not twice with the click that may follow
  const p2 = home.document.querySelector('.proof a[href="/project2"]');
  p2.dispatchEvent(new home.MouseEvent("auxclick", { bubbles: true, button: 1 }));
  click(home, p2);
  assert.equal(named(home, "case_study_open").filter((e) => e.params.project_id === "bharatintel").length, 1);
  // plain navigation links are not actions
  click(home, home.document.querySelector('.site-header a[href="/work"]'));
  assert.equal(events(home).filter((e) => e.name !== "page_view").length, 3);
  assertClean(home);

  const cs = open("circuitsaathi.html", "https://www.techtyphoon.me/circuitsaathi", { consent: "granted" });
  click(cs, cs.document.querySelector('a[href="https://circuitsaathi.tech/"]'));
  assert.deepEqual(named(cs, "demo_open").map((e) => e.params), [
    { page_id: "case_circuitsaathi", demo_id: "circuitsaathi", link_location: "meta" },
  ]);
  click(cs, cs.document.querySelector('a.next[href="/project"]'));
  assert.deepEqual(named(cs, "case_study_open").map((e) => e.params), [
    { page_id: "case_circuitsaathi", project_id: "snappdf", link_location: "next_link" },
  ]);
  assertClean(cs);

  const contact = open("contact.html", "https://www.techtyphoon.me/contact", { consent: "granted" });
  click(contact, contact.document.querySelector("a.mail"));
  click(contact, contact.document.querySelector('a[href^="https://www.linkedin.com/"]'));
  click(contact, contact.document.querySelector('a[href^="https://github.com/"]'));
  assert.deepEqual(named(contact, "contact_click").map((e) => e.params.method), ["email", "linkedin"]);
  assertClean(contact);
});

test("homepage redaction illustration counts as demo_open once per page view", () => {
  const w = open("index.html", "https://www.techtyphoon.me/", { consent: "granted" });
  const tryBtn = w.document.querySelector("[data-redact-try]");
  click(w, tryBtn);
  click(w, tryBtn);
  assert.deepEqual(named(w, "demo_open").map((e) => e.params), [
    { page_id: "home", demo_id: "redaction_illustration", link_location: "hero" },
  ]);
});

test("a typo'd URL is reported as the 404 page, never by its address", () => {
  const w = open("404.html", "https://www.techtyphoon.me/admin/reset?token=abc123", { consent: "granted" });
  const config = gtagCalls(w).find((c) => c[0] === "config");
  assert.equal(config[2].page_location, "https://www.techtyphoon.me/404");
  assert.deepEqual(named(w, "page_view")[0].params, { page_id: "not_found" });
});

test("Global Privacy Control: no banner and nothing loads, even with an earlier Allow", () => {
  const w = open("index.html", "https://www.techtyphoon.me/", { consent: "granted", gpc: true });
  assert.equal(banner(w), null);
  assert.equal(gtagScript(w), null);
  assert.equal(w.dataLayer, undefined);
});

for (const url of [
  "https://techtyphoon.me/",
  "http://localhost:5173/",
  "http://127.0.0.1:4173/",
  "https://portfolio0-git-seo-analytics-techtyphoon.vercel.app/",
]) {
  test(`off outside production: ${url}`, () => {
    const w = open("index.html", url, { consent: "granted" });
    assert.equal(banner(w), null);
    assert.equal(gtagScript(w), null);
    assert.equal(w.dataLayer, undefined);
  });
}

test("off when no measurement ID is configured, and the privacy page says so", () => {
  const w = open("index.html", "https://www.techtyphoon.me/", { build: "noId", consent: "granted" });
  assert.equal(banner(w), null);
  assert.equal(gtagScript(w), null);
  assert.equal(w.dataLayer, undefined);
  assert.ok(!bundleFor(dirs.noId).includes("G-TEST000000"));
  const p = open("privacy.html", "https://www.techtyphoon.me/privacy", { build: "noId" });
  assert.match(p.document.querySelector("[data-analytics-status]").textContent, /not switched on/);
  assert.equal(p.document.querySelector("[data-analytics-buttons]").hidden, true);
});

test("privacy page lets a visitor change their mind", () => {
  const w = open("privacy.html", "https://www.techtyphoon.me/privacy");
  const status = () => w.document.querySelector("[data-analytics-status]").textContent;
  assert.match(status(), /haven't chosen/);
  assert.equal(w.document.querySelector("[data-analytics-buttons]").hidden, false);
  click(w, w.document.querySelector('[data-analytics-settings] [data-consent="granted"]'));
  assert.match(status(), /You allowed/);
  assert.equal(named(w, "page_view").length, 1);
  w.document.cookie = "_ga=GA1.1.123.456; path=/";
  click(w, w.document.querySelector('[data-analytics-settings] [data-consent="denied"]'));
  assert.match(status(), /said no/);
  assert.deepEqual(gtagCalls(w).filter((c) => c[0] === "consent").pop(), ["consent", "update", { analytics_storage: "denied" }]);
  assert.ok(!/_ga=/.test(w.document.cookie), "GA cookie removed");
  click(w, w.document.querySelector('a.mail, a[href^="mailto:"]'));
  assert.equal(named(w, "contact_click").length, 0, "nothing is sent after turning it off");
});

test("local debug mode records events in the page only, never loading gtag.js", () => {
  const w = open("index.html", "http://localhost:4173/", { debug: true, consent: "granted" });
  assert.equal(gtagScript(w), null);
  assert.equal(w.dataLayer, undefined);
  assert.deepEqual(plain(w.__ttAnalyticsEvents[0]), { name: "page_view", params: { page_id: "home" } });
  click(w, w.document.querySelector('.also a[href="/project3"]'));
  assert.deepEqual(plain(w.__ttAnalyticsEvents[1]), {
    name: "case_study_open", params: { page_id: "home", project_id: "finance_backend", link_location: "card" },
  });
  // the debug switch is ignored on the real site
  const prod = open("index.html", "https://www.techtyphoon.me/", { build: "noId", debug: true, consent: "granted" });
  assert.equal(prod.__ttAnalyticsEvents, undefined);
});

const CONSENT_KEY = "tt-analytics-consent";
const disabled = (w) => w["ga-disable-" + TEST_ID];

function openTabs() {
  // Separate jsdom windows do not share Storage; give them a shared backing
  // store and control when notifications are delivered, including missed ones.
  const entries = new Map([[CONSENT_KEY, "granted"]]);
  const sharedStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    clear: () => entries.clear(),
  };
  const home = open("index.html", "https://www.techtyphoon.me/", { sharedStorage });
  const privacy = open("privacy.html", "https://www.techtyphoon.me/privacy", { sharedStorage });
  const choose = (value) => click(privacy, privacy.document.querySelector(`[data-analytics-settings] [data-consent="${value}"]`));
  const notify = (key = CONSENT_KEY, newValue = sharedStorage.getItem(CONSENT_KEY)) =>
    home.dispatchEvent(new home.StorageEvent("storage", { key, newValue }));
  return { home, privacy, sharedStorage, choose, notify };
}

test("withdrawal in another tab blocks a case-study click even before storage notification", () => {
  const { home, choose, notify } = openTabs();
  const card = home.document.querySelector('.proof a[href="/project2"]');
  assert.equal(named(home, "page_view").length, 1);
  assert.equal(disabled(home), false);
  choose("denied");
  click(home, card);
  assert.equal(named(home, "case_study_open").length, 0);
  assert.equal(disabled(home), true);
  notify();
  assert.equal(gtagCalls(home).filter((c) => c[0] === "consent" && c[1] === "update").length, 1);
});

test("cross-tab storage change disables the loaded tag, then explicit re-opt-in restores collection", () => {
  const { home, choose, notify } = openTabs();
  choose("denied");
  notify();
  assert.equal(disabled(home), true);
  const card = home.document.querySelector('.also a[href="/project3"]');
  click(home, card);
  assert.equal(named(home, "case_study_open").length, 0);
  choose("granted");
  notify(CONSENT_KEY, "denied"); // stale notification: storage already has the newer grant
  assert.equal(disabled(home), false);
  click(home, card);
  assert.equal(named(home, "case_study_open").length, 1);
  assert.equal(named(home, "page_view").length, 1);
  assert.equal(home.document.querySelectorAll("script[data-gtag]").length, 1);
  assert.equal(gtagCalls(home).filter((c) => c[0] === "config").length, 1);
});

test("restoring a cached tab after it missed withdrawal does not send a new page view", () => {
  const { home, choose } = openTabs();
  choose("denied");
  home.dispatchEvent(new home.PageTransitionEvent("pageshow", { persisted: true }));
  assert.equal(named(home, "page_view").length, 1);
  assert.equal(disabled(home), true);
  click(home, home.document.querySelector("[data-redact-try]"));
  assert.equal(named(home, "demo_open").length, 0);
});

test("clearing the shared choice stops the tag and shows the choice again", () => {
  const { home, sharedStorage, notify } = openTabs();
  sharedStorage.clear();
  notify(null);
  assert.equal(disabled(home), true);
  assert.ok(banner(home));
});

test("homepage Reset button and ranking example send no events", () => {
  const w = open("index.html", "https://www.techtyphoon.me/", { consent: "granted" });
  click(w, w.document.querySelector("[data-redact-reset]"));
  const range = w.document.querySelector("[data-rank-count]");
  range.dispatchEvent(new w.Event("input", { bubbles: true }));
  range.dispatchEvent(new w.Event("change", { bubbles: true }));
  assert.deepEqual(events(w).map((e) => e.name), ["page_view"]);
  // the first real use of the illustration still counts once
  click(w, w.document.querySelector("[data-redact-try]"));
  assert.equal(named(w, "demo_open").length, 1);
});
