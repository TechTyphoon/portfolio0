import { initAnalytics } from "./analytics.js";

document.documentElement.classList.add("js");

// theme: system (default) -> light -> dark
const root = document.documentElement;
const themeBtn = document.querySelector(".theme-btn");
const LABEL = { system: "match system", light: "light", dark: "dark" };
const applyTheme = (pref) => {
  root.dataset.themePref = pref;
  if (pref === "system") delete root.dataset.theme; else root.dataset.theme = pref;
  try { pref === "system" ? localStorage.removeItem("theme") : localStorage.setItem("theme", pref); } catch {}
  if (themeBtn) { const l = "Theme: " + LABEL[pref]; themeBtn.setAttribute("aria-label", l); themeBtn.title = l; }
};
if (themeBtn) {
  applyTheme(root.dataset.themePref || "system");
  themeBtn.addEventListener("click", () => {
    const order = ["system", "light", "dark"];
    applyTheme(order[(order.indexOf(root.dataset.themePref || "system") + 1) % 3]);
  });
}

// header border once scrolled
const header = document.querySelector(".site-header");
const onScroll = () => header && header.classList.toggle("scrolled", window.scrollY > 8);
onScroll();
window.addEventListener("scroll", onScroll, { passive: true });

// mobile menu
const btn = document.querySelector(".menu-btn");
const nav = document.querySelector(".nav");
if (btn && nav) {
  btn.addEventListener("click", () => {
    const open = nav.classList.toggle("open");
    btn.setAttribute("aria-expanded", String(open));
    btn.textContent = open ? "Close" : "Menu";
  });
}

// local time in Bengaluru
const clock = document.querySelector("[data-clock]");
if (clock) {
  const fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
  const tick = () => { clock.textContent = fmt.format(new Date()) + " IST"; };
  tick();
  setInterval(tick, 15000);
}

// reveal on scroll
const items = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  items.forEach((el) => io.observe(el));
} else {
  items.forEach((el) => el.classList.add("in"));
}

// copy citation
document.querySelectorAll("[data-copy]").forEach((b) => {
  b.addEventListener("click", async () => {
    const text = document.getElementById(b.dataset.copy).textContent;
    try { await navigator.clipboard.writeText(text); b.textContent = "Copied"; }
    catch { b.textContent = "Select and copy"; }
    setTimeout(() => (b.textContent = "Copy"), 1800);
  });
});

// homepage hero: "Can you still copy it?" redaction illustration (synthetic text only, never touches the clipboard)
const redact = document.querySelector("[data-redact-demo]");
if (redact) {
  const address = redact.querySelector(".redaction-text").textContent;
  const result = redact.querySelector("[data-redact-result]");
  const idle = result.innerHTML;
  const mode = () => redact.querySelector('input[name="redact-mode"]:checked').value;
  const setMode = () => { redact.dataset.mode = mode(); result.innerHTML = idle; };
  redact.querySelectorAll('input[name="redact-mode"]').forEach((r) => r.addEventListener("change", setMode));
  redact.querySelector("[data-redact-try]").addEventListener("click", () => {
    const covered = mode() === "covered";
    const out = document.createElement("div");
    const label = document.createElement("span");
    label.className = "label";
    label.textContent = "You copied";
    const paste = document.createElement("code");
    paste.className = "redact-paste";
    paste.textContent = covered ? address : "[No address to copy]";
    const verdict = document.createElement("p");
    verdict.className = "redact-verdict";
    verdict.textContent = covered ? "The text is still there." : "The original text is gone.";
    out.append(label, paste, verdict);
    result.replaceChildren(out);
  });
  setMode();
}

// analytics: off unless configured for production and the visitor allows it (see ANALYTICS.md)
initAnalytics();
