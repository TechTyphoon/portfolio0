// Pure helpers for the site's analytics. No DOM, no network: unit-tested in tests/analytics-core.test.mjs.
//
// Privacy rules this file enforces:
// - only stable IDs from the allowlists below ever leave the browser, never raw URLs, query strings,
//   link targets, form input or email addresses;
// - a page the allowlist doesn't know (a 404 at a typo'd URL) is reported as "not_found" at "/404".

export const SITE_ORIGIN = "https://www.techtyphoon.me";
export const PRODUCTION_HOST = "www.techtyphoon.me";
export const CONSENT_KEY = "tt-analytics-consent"; // "granted" | "denied"
export const DEBUG_KEY = "tt-analytics-debug"; // "1" turns on the local debug sink (never sends anything)

// Every public page, by clean path. tests/site-check.mjs fails the build check if a page is missing here.
export const PAGE_IDS = {
  "/": "home",
  "/work": "work",
  "/freelance": "freelance",
  "/research": "research",
  "/blog": "blog",
  "/about": "about",
  "/contact": "contact",
  "/privacy": "privacy",
  "/circuitsaathi": "case_circuitsaathi",
  "/project": "case_snappdf",
  "/project2": "case_bharatintel",
  "/project3": "case_finance_backend",
  "/project4": "case_carousel_studio",
  "/blog/android-banking-trojan": "post_android_banking_trojan",
  "/blog/github-account-suspension": "post_github_account_suspension",
  "/blog/pdf-redaction": "post_pdf_redaction",
  "/blog/ai-news-ranking": "post_ai_news_ranking",
  "/publication1": "paper_edge_object_detection",
  "/publication2": "paper_vehicle_detection",
  "/publication3": "paper_data_poisoning_ids",
  "/publication4": "paper_rafl",
  "/publication5": "paper_blockchain_iot",
  "/404": "not_found",
};

// Case-study pages and the project each one is about.
export const CASE_STUDIES = {
  "/circuitsaathi": "circuitsaathi",
  "/project": "snappdf",
  "/project2": "bharatintel",
  "/project3": "finance_backend",
  "/project4": "carousel_studio",
};

// Live demos, matched on the exact host of the link.
export const DEMO_HOSTS = {
  "circuitsaathi.tech": "circuitsaathi",
  "www.circuitsaathi.tech": "circuitsaathi",
  "carousel-studio-taupe.vercel.app": "carousel_studio",
};

// Places where a visitor checks the work itself, matched on the exact host. A click here is interest, not a lead.
export const PROOF_HOSTS = {
  "github.com": "github",
  "www.github.com": "github",
  "play.google.com": "google_play",
};

// Contact channels, matched on the exact host of the link. mailto: is handled separately.
export const CONTACT_HOSTS = {
  "www.linkedin.com": "linkedin",
  "linkedin.com": "linkedin",
  "x.com": "x",
  "twitter.com": "x",
};

const ALLOWED_PARAMS = ["page_id", "project_id", "demo_id", "method", "link_location"];
const ID_RE = /^[a-z0-9_]{1,40}$/;

/** Strip a trailing slash and ".html" so "/blog/pdf-redaction.html/" and "/blog/pdf-redaction" match. */
export function cleanPath(pathname) {
  let p = String(pathname || "/").split("?")[0].split("#")[0];
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  if (p.endsWith(".html")) p = p.slice(0, -5);
  if (p === "/index") p = "/";
  return p || "/";
}

/** Stable page ID for a path; anything unknown counts as not_found. */
export function pageIdFor(pathname) {
  return PAGE_IDS[cleanPath(pathname)] || "not_found";
}

/** The URL GA4 sees for a page: canonical origin + known clean path. Never a query string or hash. */
export function pageLocationFor(pathname) {
  const p = cleanPath(pathname);
  return SITE_ORIGIN + (PAGE_IDS[p] ? p : "/404");
}

/** Referrer reduced to something safe: a known page on this site, or another site's origin only. */
export function safeReferrer(referrer) {
  if (!referrer) return "";
  let u;
  try { u = new URL(referrer); } catch { return ""; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "";
  if (u.hostname === PRODUCTION_HOST) return pageLocationFor(u.pathname);
  return u.origin;
}

/** Keep only allowlisted parameters whose values are short lowercase IDs. Everything else is dropped. */
export function sanitizeParams(params) {
  const out = {};
  for (const k of ALLOWED_PARAMS) {
    const v = params && params[k];
    if (typeof v === "string" && ID_RE.test(v)) out[k] = v;
  }
  return out;
}

/**
 * Work out which tracked action, if any, a click on a link with this href is.
 * `href` is the resolved absolute URL (anchor.href); `ownHost` is the host the page is served from
 * (always www.techtyphoon.me when analytics really runs). Returns { name, params } or null.
 */
export function classifyLink(href, ownHost = PRODUCTION_HOST) {
  let u;
  try { u = new URL(href); } catch { return null; }
  if (u.protocol === "mailto:") return { name: "contact_click", params: { method: "email" } };
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname === ownHost || u.hostname === PRODUCTION_HOST) {
    const path = cleanPath(u.pathname);
    if (path.startsWith("/resume/")) return { name: "resume_download", params: {} };
    const project = CASE_STUDIES[path];
    return project ? { name: "case_study_open", params: { project_id: project } } : null;
  }
  const host = u.hostname.toLowerCase();
  if (DEMO_HOSTS[host]) return { name: "demo_open", params: { demo_id: DEMO_HOSTS[host] } };
  if (CONTACT_HOSTS[host]) return { name: "contact_click", params: { method: CONTACT_HOSTS[host] } };
  if (PROOF_HOSTS[host]) return { name: "proof_open", params: { method: PROOF_HOSTS[host] } };
  return null;
}

/** Analytics may only run on the production host, in a production build, with a real GA4 ID. */
export function isConfigured({ measurementId, isProdBuild, hostname }) {
  return Boolean(isProdBuild) && hostname === PRODUCTION_HOST && /^G-[A-Z0-9]{4,20}$/.test(measurementId || "");
}

/**
 * Drops repeats of the same event within a short window (double clicks, a click plus auxclick,
 * a module evaluated twice). Page views use their own once-per-navigation key.
 */
export function createDeduper(windowMs = 1000, now = () => Date.now()) {
  const seen = new Map();
  return (key) => {
    const t = now();
    const last = seen.get(key);
    if (last !== undefined && t - last < windowMs) return false;
    seen.set(key, t);
    return true;
  };
}
