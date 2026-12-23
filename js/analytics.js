// Consent-gated Google Analytics 4. Off unless ALL of these hold:
//   1. a production build (vite build) with VITE_GA_MEASUREMENT_ID set to a real "G-..." ID,
//   2. the page is served from https://www.techtyphoon.me (never localhost, never *.vercel.app previews),
//   3. the visitor pressed "Allow" (stored in localStorage) and their browser doesn't send Global Privacy Control.
// Until then gtag.js is never requested and nothing is sent. See ANALYTICS.md.
import {
  CONSENT_KEY, DEBUG_KEY, PRODUCTION_HOST, classifyLink, cleanPath, createDeduper, isConfigured,
  pageIdFor, pageLocationFor, safeReferrer, sanitizeParams,
} from "./analytics-core.js";

const MEASUREMENT_ID = String(import.meta.env.VITE_GA_MEASUREMENT_ID || "").trim();
const IS_PROD_BUILD = Boolean(import.meta.env.PROD);
const TAG_SETTLE_MS = 300;

const storage = (win) => ({
  get(k) { try { return win.localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { win.localStorage.setItem(k, v); } catch {} },
});

function linkLocation(a) {
  if (a.closest(".site-header")) return "header";
  if (a.closest(".site-footer")) return "footer";
  if (a.closest(".card, .proof, .also")) return "card";
  if (a.closest(".next")) return "next_link";
  if (a.closest(".cta")) return "cta";
  if (a.closest(".hero")) return "hero";
  if (a.closest(".meta-grid")) return "meta";
  if (a.closest(".facts")) return "contact_list";
  return "inline";
}

export function initAnalytics(win = window) {
  if (win.__ttAnalyticsInit) return;
  win.__ttAnalyticsInit = true;

  const doc = win.document;
  const store = storage(win);
  const hostname = win.location.hostname;
  const configured = isConfigured({ measurementId: MEASUREMENT_ID, isProdBuild: IS_PROD_BUILD, hostname });
  // Local-only debug mode: same consent flow, but events go to the console, never to the network.
  const debug = !configured && hostname !== PRODUCTION_HOST && store.get(DEBUG_KEY) === "1";
  const mode = configured ? "ga" : debug ? "debug" : "off";
  const gpc = win.navigator && win.navigator.globalPrivacyControl === true;

  const path = cleanPath(win.location.pathname);
  const pageId = pageIdFor(path);
  const dedupe = createDeduper(1000);
  const sentPageViews = new Set();
  let sink = null;
  let gaStarted = false;
  let tagReady = false;
  const waiting = [];
  let navCount = 0;
  const disableKey = "ga-disable-" + MEASUREMENT_ID;
  const allowed = () => mode !== "off" && !gpc && store.get(CONSENT_KEY) === "granted";

  const send = (name, params = {}) => {
    // A click can run before the other tab's queued storage event, or after a
    // frozen document is restored. Never treat the in-memory sink as consent.
    if (!allowed()) {
      stop();
      return false;
    }
    if (!sink) return false;
    sink(name, sanitizeParams({ page_id: pageId, ...params }));
    return true;
  };

  const sendPageView = () => {
    const key = "nav" + navCount;
    if (!sink || sentPageViews.has(key)) return;
    if (send("page_view")) sentPageViews.add(key);
  };

  const gaSettings = {
    page_location: pageLocationFor(path),
    page_referrer: safeReferrer(doc.referrer),
    page_title: doc.title,
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
  };
  const gaSink = (name, params) => {
    if (tagReady) win.gtag("event", name, params); else waiting.push([name, params]);
  };

  // Google's tag sends a page view of its own while it starts, whatever send_page_view says,
  // with the full address and referrer. So it stays disabled until it has started. Then the
  // clean settings go in with "set" (it can ignore "config") and the waiting events follow.
  const openTag = () => {
    tagReady = true;
    if (!sink || !allowed()) return;
    win[disableKey] = false;
    win.gtag("set", gaSettings);
    for (const [name, params] of waiting.splice(0)) win.gtag("event", name, params);
  };

  const startGa = () => {
    if (gaStarted) {
      win.gtag("consent", "update", { analytics_storage: "granted" });
      if (tagReady) {
        win[disableKey] = false;
        win.gtag("set", gaSettings);
      }
      sink = gaSink;
      return;
    }
    gaStarted = true;
    win[disableKey] = true;
    win.dataLayer = win.dataLayer || [];
    win.gtag = win.gtag || function gtag() { win.dataLayer.push(arguments); };
    win.gtag("consent", "default", {
      ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted",
    });
    win.gtag("js", new Date());
    win.gtag("config", MEASUREMENT_ID, { send_page_view: false, ...gaSettings });
    sink = gaSink;
    if (!doc.querySelector("script[data-gtag]")) {
      const s = doc.createElement("script");
      s.async = true;
      s.dataset.gtag = "";
      s.src = "https://www.googletagmanager.com/gtag/js?id=" + encodeURIComponent(MEASUREMENT_ID);
      s.addEventListener("load", () => win.setTimeout(openTag, TAG_SETTLE_MS));
      doc.head.appendChild(s);
    }
  };

  const startDebug = () => {
    win.__ttAnalyticsEvents = win.__ttAnalyticsEvents || [];
    sink = (name, params) => {
      win.__ttAnalyticsEvents.push({ name, params });
      if (win.console) win.console.info("[analytics debug, not sent]", name, params);
    };
  };

  const start = () => {
    if (sink || !allowed()) return;
    if (mode === "ga") startGa(); else if (mode === "debug") startDebug();
    sendPageView();
  };

  const stop = () => {
    if (!sink) return;
    sink = null;
    waiting.length = 0;
    if (!tagReady) sentPageViews.clear(); // it was waiting, so it never went out
    if (mode === "ga") {
      // Disable an already loaded tag before notifying it of denied consent.
      win[disableKey] = true;
      win.gtag("consent", "update", { analytics_storage: "denied" });
    }
    // remove GA cookies (_ga, _ga_<id>) set on this host or the parent domain
    for (const c of doc.cookie.split(";")) {
      const name = c.split("=")[0].trim();
      if (!/^_ga(_|$)/.test(name)) continue;
      for (const domain of ["", "; domain=.techtyphoon.me", "; domain=" + hostname]) {
        doc.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/" + domain;
      }
    }
  };

  const banner = { el: null };
  const hideBanner = () => { if (banner.el) { banner.el.remove(); banner.el = null; } };
  const choose = (choice) => {
    store.set(CONSENT_KEY, choice);
    syncConsent();
  };
  const showBanner = () => {
    if (banner.el || !doc.body) return;
    const el = doc.createElement("div");
    el.className = "consent";
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", "Analytics choice");
    el.innerHTML =
      '<p>Can I count visits? I use Google Analytics to see which pages and projects get opened. No ads, and nothing you type. <a class="link" href="/privacy">Details</a></p>' +
      '<div class="consent-actions"><button class="btn primary" type="button" data-consent="granted">Allow</button>' +
      '<button class="btn" type="button" data-consent="denied">No thanks</button></div>';
    el.addEventListener("click", (e) => {
      const b = e.target.closest("[data-consent]");
      if (b) choose(b.dataset.consent);
    });
    doc.body.appendChild(el);
    banner.el = el;
  };

  // Privacy page: show the current state and let people change their mind.
  function renderSettings() {
    const box = doc.querySelector("[data-analytics-settings]");
    if (!box) return;
    const status = box.querySelector("[data-analytics-status]");
    const buttons = box.querySelector("[data-analytics-buttons]");
    const choice = store.get(CONSENT_KEY);
    let text;
    if (mode === "off") text = "Analytics is not switched on for this site right now, so nothing is being counted.";
    else if (gpc) text = "Your browser sends a Global Privacy Control signal, so analytics stays off for you.";
    else if (choice === "granted") text = "You allowed analytics on this browser.";
    else if (choice === "denied") text = "You said no to analytics on this browser.";
    else text = "You haven't chosen yet, so nothing is being counted.";
    if (status) status.textContent = text;
    if (buttons) buttons.hidden = mode === "off" || gpc;
  }
  const settings = doc.querySelector("[data-analytics-settings]");
  if (settings) {
    settings.addEventListener("click", (e) => {
      const b = e.target.closest("[data-consent]");
      if (b) choose(b.dataset.consent);
    });
  }

  // Meaningful actions.
  const onLink = (e) => {
    if (!sink) return;
    const a = e.target && e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    const action = classifyLink(a.href, hostname);
    if (!action) return;
    // a case study linking to itself is not an "open"
    if (action.name === "case_study_open" && pageId.startsWith("case_") && pageId === "case_" + action.params.project_id) return;
    if (!dedupe(action.name + ":" + JSON.stringify(action.params))) return;
    send(action.name, { ...action.params, link_location: linkLocation(a) });
  };
  doc.addEventListener("click", onLink, true);
  doc.addEventListener("auxclick", (e) => { if (e.button === 1) onLink(e); }, true);

  // The homepage "Can you still copy it?" illustration counts once per page view, on first use.
  const demo = doc.querySelector("[data-redact-demo]");
  if (demo) {
    let used = false;
    const onUse = () => {
      if (used || !sink) return;
      used = send("demo_open", { demo_id: "redaction_illustration", link_location: "hero" });
    };
    demo.addEventListener("click", (e) => { if (e.target.closest("[data-redact-try]")) onUse(); });
    demo.addEventListener("change", onUse);
  }

  function syncConsent() {
    const choice = store.get(CONSENT_KEY);
    if (allowed()) {
      hideBanner();
      start();
    } else {
      stop();
      if (mode !== "off" && !gpc && choice !== "denied") showBanner();
      else hideBanner();
    }
    renderSettings();
  }

  // The initiating tab handles its own update; other tabs receive a storage event.
  // Read the latest stored choice, not the event payload, which may already be stale.
  win.addEventListener("storage", (e) => {
    if (e.key === CONSENT_KEY || e.key === null) syncConsent();
  });
  doc.addEventListener("visibilitychange", () => {
    if (doc.visibilityState === "visible") syncConsent();
  });
  // A frozen document may have missed the update. Reconcile before any restored view.
  win.addEventListener("pageshow", (e) => {
    if (e.persisted) navCount += 1;
    syncConsent();
    if (e.persisted) sendPageView();
  });

  syncConsent();
}
