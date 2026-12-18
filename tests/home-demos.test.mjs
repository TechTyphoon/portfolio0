// Homepage demos (redaction illustration and the BharatIntel ranking example), run in jsdom.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const html = readFileSync(new URL("../index.html", import.meta.url), "utf8");
const main = readFileSync(new URL("../js/main.js", import.meta.url), "utf8")
  .replace(/^import .*$/m, "")
  .replace(/^initAnalytics\(\);$/m, "");

function load() {
  const dom = new JSDOM(html, { runScripts: "outside-only", url: "http://localhost/" });
  const w = dom.window;
  w.matchMedia = () => ({ matches: false });
  w.eval(main);
  open.push(w);
  return w;
}
const open = [];
after(() => open.forEach((w) => w.close())); // the clock's setInterval would keep the process alive
const pick = (w, value) => {
  const r = w.document.querySelector(`input[name="redact-mode"][value="${value}"]`);
  r.checked = true;
  r.dispatchEvent(new w.Event("change", { bubbles: true }));
};
const tryCopy = (w) => w.document.querySelector("[data-redact-try]").click();
const result = (w) => w.document.querySelector("[data-redact-result]").textContent.replace(/\s+/g, " ").trim();

test("Covered leaves the address copyable, Redacted does not", () => {
  const w = load();
  tryCopy(w);
  assert.match(result(w), /Flat 4C, 17 Example Lane/);
  assert.match(result(w), /The text is still there\./);
  pick(w, "redacted");
  assert.match(result(w), /Pick Covered or Redacted/);
  tryCopy(w);
  assert.doesNotMatch(result(w), /Example Lane/);
  assert.match(result(w), /The original text is gone\./);
});

test("Reset puts the illustration back to Covered with an empty result", () => {
  const w = load();
  pick(w, "redacted");
  tryCopy(w);
  w.document.querySelector("[data-redact-reset]").click();
  assert.equal(w.document.querySelector("input[name=\"redact-mode\"]:checked").value, "covered");
  assert.equal(w.document.querySelector("[data-redact-demo]").dataset.mode, "covered");
  assert.match(result(w), /Pick Covered or Redacted/);
});

test("ranking example follows the rule in composite.py: 15% per story already picked, capped at 50%", () => {
  const w = load();
  const range = w.document.querySelector("[data-rank-count]");
  const cut = () => w.document.querySelector("[data-rank-cut]").textContent;
  const eff = () => w.document.querySelector("[data-rank-eff]").textContent;
  const verdict = () => w.document.querySelector("[data-rank-verdict]").textContent;
  const expected = { 0: ["0%", "8.0", /Politics/], 1: ["15%", "6.8", /Politics/], 2: ["30%", "5.6", /Science/], 3: ["45%", "4.4", /Science/], 4: ["50%", "4.0", /Science/], 5: ["50%", "4.0", /Science/] };
  for (const [n, [c, e, v]] of Object.entries(expected)) {
    range.value = n;
    range.dispatchEvent(new w.Event("input", { bubbles: true }));
    assert.equal(cut(), c, `cut at ${n}`);
    assert.equal(eff(), e, `score at ${n}`);
    assert.match(verdict(), v, `verdict at ${n}`);
  }
});
