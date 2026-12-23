// The phone menu: opens, closes with Escape or an outside tap, and tells screen readers its state.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const main = readFileSync(join(ROOT, "js/main.js"), "utf8").replace(/^import .*$/m, "").replace("initAnalytics();", "");

function open() {
  const dom = new JSDOM(readFileSync(join(ROOT, "about.html"), "utf8"), { url: "https://www.techtyphoon.me/about", runScripts: "outside-only", pretendToBeVisual: true });
  dom.window.eval(main);
  const { document } = dom.window;
  return { w: dom.window, document, btn: document.querySelector(".menu-btn"), nav: document.querySelector(".nav") };
}
const isOpen = ({ btn, nav }) => {
  assert.equal(btn.getAttribute("aria-expanded"), String(nav.classList.contains("open")));
  return nav.classList.contains("open");
};

test("the menu button controls the menu it names, and its label is its visible text", () => {
  const p = open();
  assert.equal(p.btn.getAttribute("aria-controls"), p.nav.id);
  assert.equal(p.btn.hasAttribute("aria-label"), false);
  assert.equal(isOpen(p), false);
  p.btn.click();
  assert.equal(isOpen(p), true);
  assert.equal(p.btn.textContent, "Close");
  p.btn.click();
  assert.equal(isOpen(p), false);
  p.w.close();
});

test("Escape closes the menu and returns focus to the button", () => {
  const p = open();
  p.btn.click();
  p.nav.querySelector("a").focus();
  p.document.dispatchEvent(new p.w.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  assert.equal(isOpen(p), false);
  assert.equal(p.document.activeElement, p.btn);
  p.w.close();
});

test("a tap outside closes the menu, and so does coming back to the page", () => {
  const p = open();
  p.btn.click();
  p.document.querySelector("main").click();
  assert.equal(isOpen(p), false);
  p.btn.click();
  p.w.dispatchEvent(new p.w.Event("pageshow"));
  assert.equal(isOpen(p), false);
  p.w.close();
});
