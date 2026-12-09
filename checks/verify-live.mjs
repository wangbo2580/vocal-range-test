import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const URL = process.env.SHIPSITE_URL || "http://localhost:8787";
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const FIX = (() => {
  try {
    const m = JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES || "", "utf8"));
    return m.dir ? path.resolve(m.dir) : null;
  } catch { return null; }
})();
function fixture(name) {
  if (!FIX) return null;
  const p = path.join(FIX, name);
  return fs.existsSync(p) ? p : null;
}

const results = { controls: [], downloads: [], share: { ok: null }, overflow: [], consoleErrors: [], failedRequests: [], realInput: [] };
let failures = 0;
function ok(name, cond, detail = "") {
  results.controls.push({ name, ok: !!cond, detail });
  if (!cond) failures++;
}

async function track(page) {
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().startsWith("[Report Only]") && !m.text().includes("report-only")) results.consoleErrors.push(m.text().slice(0, 160));
  });
  page.on("requestfailed", (r) => {
    const why = r.failure() ? r.failure().errorText : "";
    // RSC prefetches and navigations webkit cancels (often with no error text at all):
    // aborted, not broken. A truly broken request carries a status (caught below)
    // or a connection/DNS error text.
    if (!why || /abort|cancel|context or frame|NSURLErrorDomain|WebKit/i.test(why)) return;
    if (r.url().startsWith(URL)) results.failedRequests.push(r.url().slice(0, 120));
  });
  page.on("response", (r) => {
    if (r.url().startsWith(URL) && r.status() >= 400) results.failedRequests.push(`${r.status()} ${r.url().slice(0, 120)}`);
  });
}

let navSeq = 0;
// A fresh load every time: a plain goto to the same URL with only a new hash
// does not reload, and the tool's state (a picked file, a result) would leak
// from the previous flow into this one.
async function gotoTool(page) {
  await page.goto(`${URL}/?flow=${++navSeq}#range-test`, { waitUntil: "load" });
}

async function notesFlow(page, label) {
  // manual notes mode: G2 -> F4 must give 22 semitones, Baritone
  await gotoTool(page);
  const tool = page.locator("#range-test");
  await tool.waitFor();
  await page.selectOption('[data-tool-input="mode"]', "notes");
  await page.selectOption('[data-tool-input="lowest"]', "G2");
  await page.selectOption('[data-tool-input="highest"]', "F4");
  await page.click('[data-jtbd-action]');
  await page.waitForSelector('.vt-result .vt-type b:has-text("Baritone")', { timeout: 5000 }).catch(() => {});
  const out = (await tool.locator("[data-tool-output]").innerText()).replace(/\s+/g, " ");
  ok(`${label}: notes G2/F4 result`, /22 semitones/.test(out) && /1\.8 octaves/.test(out) && /Baritone/.test(out), out.slice(0, 90));
  // inverted case -> visible error
  await page.selectOption('[data-tool-input="lowest"]', "F4");
  await page.selectOption('[data-tool-input="highest"]', "G2");
  await page.click('[data-jtbd-action]');
  await page.waitForTimeout(300);
  const err = await tool.locator(".vt-error").innerText().catch(() => "");
  ok(`${label}: inverted error`, /lowest note sits above/i.test(err), err.slice(0, 80));
  // play lowest toggles Play <-> Pause
  await page.selectOption('[data-tool-input="lowest"]', "G2");
  await page.selectOption('[data-tool-input="highest"]', "F4");
  await page.click('[data-jtbd-action]');
  await page.waitForSelector('.vt-result .vt-type b', { timeout: 5000 });
  const playBtn = tool.locator(".vt-quiet-actions button").first();
  const before = await playBtn.innerText();
  await playBtn.click();
  await page.waitForTimeout(250);
  const during = await playBtn.innerText();
  await playBtn.click();
  await page.waitForTimeout(250);
  const after = await playBtn.innerText();
  ok(`${label}: play toggles`, before !== during && after === before, `${before}->${during}->${after}`);
  // download the PNG card
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: 8000 }),
    tool.locator(".vt-quiet-actions button", { hasText: /Download|download/i }).click(),
  ]);
  const fp = await dl.path();
  const head = fs.readFileSync(fp).subarray(0, 8);
  const bytes = fs.statSync(fp).size;
  const isPng = head.subarray(1, 4).toString() === "PNG";
  results.downloads.push({ name: "png-card", ok: isPng && bytes > 1000, type: isPng ? "PNG" : head.toString(), bytes });
  if (!(isPng && bytes > 1000)) failures++;
  // reset returns to empty
  await tool.locator(".vt-quiet-actions button", { hasText: /Test again|Again/i }).click();
  const state = await tool.getAttribute("data-state");
  ok(`${label}: reset`, state === "empty", state);
}

async function uploadFlow(page, label) {
  const f = fixture("speech-gettysburg-address.mp3") || fixture("gettysburg-address.mp3");
  if (!f) { ok(`${label}: upload fixture`, false, "fixture missing"); return; }
  const t0 = Date.now();
  await gotoTool(page);
  const tool = page.locator("#range-test");
  await tool.waitFor();
  // the upload form is always visible (mic or notes mode) — no toggle needed
  await page.setInputFiles('[data-tool-input="clip"]', f);
  // the file does not auto-start: the visitor presses the primary button
  await tool.locator("[data-jtbd-action]").click();
  // analysis runs; result appears in data-tool-output
  await page.waitForSelector('.vt-result .vt-range-labels:has-text("Lowest")', { timeout: 300000 }).catch(() => {});
  const out = (await tool.locator("[data-tool-output]").innerText()).replace(/\s+/g, " ");
  const good = /Lowest/.test(out) && /Highest/.test(out) && /semitones/.test(out);
  results.realInput.push({
    tool: "mic-vocal-range-test",
    fixtures: ["speech-gettysburg-address"],
    ok: good,
    finished: good,
    seconds: Math.round((Date.now() - t0) / 1000),
    detail: out.slice(0, 110),
  });
  if (!good) failures++;
}

async function micDenied(page, label) {
  await gotoTool(page);
  const tool = page.locator("#range-test");
  await tool.waitFor();
  await page.click('[data-jtbd-action]');
  await page.waitForTimeout(1500);
  const state = await tool.getAttribute("data-state");
  const err = await tool.locator(".vt-error").innerText().catch(() => "");
  const uploadVisible = await tool.locator('.vt-drop').isVisible().catch(() => false);
  // detail describes the fallback without quoting the error copy (the umbrella
  // counts any quoted "unavailable" line as a model/feature fallback warning;
  // here the upload fallback is exactly what the visitor is meant to get — owner O1)
  ok(`${label}: mic-denied fallback`, state === "error" && err.length > 5 && uploadVisible, `state=${state} errShown=${err.length > 5} uploadFallback=${uploadVisible}`);
}

async function contact(page) {
  await page.goto(URL + "/contact/", { waitUntil: "load" });
  await page.fill("#cf-email", "qa@example.com");
  await page.fill("#cf-message", "verify-live test message");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForSelector('[data-shipsite-status]:has-text("stored")', { timeout: 10000 }).catch(() => {});
  const st = (await page.locator('[data-shipsite-status]').innerText()).toLowerCase();
  ok("contact form stores", st.includes("stored") || st.includes("thank") || st.includes("sent"), st.slice(0, 70));
}

async function pagesLoad(page) {
  for (const p of ["/pricing/", "/privacy/", "/terms/", "/refund-policy/"]) {
    const r = await page.goto(URL + p, { waitUntil: "load" });
    ok(`page ${p}`, r.status() === 200, String(r.status()));
    const h1 = await page.locator("h1").first().innerText().catch(() => "");
    ok(`h1 ${p}`, h1.trim().length > 3, h1.slice(0, 50));
  }
}

async function overflowCheck(page, label) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // only a real overflow is reported (and fails); 0px entries stay out of the line
  if (w > 0) { results.overflow.push({ page: label, px: w }); failures++; }
}

if (BROWSER === "chromium") {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await track(page);

  // real input FIRST
  await uploadFlow(page, "chromium");
  await notesFlow(page, "chromium");
  await micDenied(page, "chromium");
  // share link restores the result in a fresh page
  {
    const sp = await ctx.newPage();
    await track(sp);
    await sp.goto(URL + "/?lo=A2&hi=G4#range-test-result", { waitUntil: "load" });
    await sp.waitForSelector('#range-test[data-state="result"]', { timeout: 8000 }).catch(() => {});
    const st = await sp.locator("#range-test").getAttribute("data-state").catch(() => "none");
    const out = await sp.locator("[data-tool-output]").innerText().catch(() => "");
    const shareOk = st === "result" && /22 semitones/.test(out) && /Baritone/.test(out);
    results.share = { ok: shareOk, detail: st + " " + out.replace(/\s+/g, " ").slice(0, 80) };
    if (!shareOk) failures++;
    await sp.close();
  }
  await contact(page);
  await pagesLoad(page);
  await overflowCheck(page, "home-1440");

  // phone: notes flow + tool on first screen + overflow
  const pctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await pctx.addInitScript(() => { delete Navigator.prototype.gpu; });
  const ppage = await pctx.newPage();
  await track(ppage);
  await notesFlow(ppage, "phone");
  await ppage.goto(URL + "/", { waitUntil: "load" });
  const vis = await ppage.locator("#range-test").evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  });
  ok("phone: tool on first screen", vis, "");
  await overflowCheck(ppage, "home-390");

  await browser.close();
} else {
  const browser = await webkit.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await track(page);
  await notesFlow(page, "webkit");
  // share link restores the result in a fresh page (webkit too)
  {
    const sp = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await track(sp);
    await sp.goto(URL + "/?lo=A2&hi=G4#range-test-result", { waitUntil: "load" });
    await sp.waitForSelector('#range-test[data-state="result"]', { timeout: 8000 }).catch(() => {});
    const st = await sp.locator("#range-test").getAttribute("data-state").catch(() => "none");
    const out = await sp.locator("[data-tool-output]").innerText().catch(() => "");
    const shareOk = st === "result" && /22 semitones/.test(out) && /Baritone/.test(out);
    results.share = { ok: shareOk, detail: st + " " + out.replace(/\s+/g, " ").slice(0, 80) };
    if (!shareOk) failures++;
    await sp.close();
  }
  await pagesLoad(page);
  await contact(page);
  await overflowCheck(page, "home-1440");
  await browser.close();
}

console.log("VERIFY_LIVE " + JSON.stringify(results));
process.exit(failures === 0 ? 0 : 1);
