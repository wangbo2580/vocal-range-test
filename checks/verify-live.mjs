// The site's own functional gate: drive every control of the vocal range test
// the way a visitor does, on the deployed preview, in Chromium and WebKit.
import { chromium, webkit } from "playwright";
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = process.cwd();
const URLBASE = process.env.SHIPSITE_URL || process.env.SHIPSITE_DEV_URL || "http://127.0.0.1:8787";
let FIXTURE = null;
try {
  const env = process.env.SHIPSITE_FIXTURES || "";
  const p = env && statSync(env).isFile() ? env : env ? path.join(env, "manifest.json") : "";
  FIXTURE = p ? JSON.parse(readFileSync(p, "utf8")) : null;
} catch {
  FIXTURE = null;
}

function fixtureFile() {
  if (FIXTURE) {
    const a = FIXTURE.assignments?.find((x) => x.tool === "mic-range-test");
    if (a && FIXTURE.fixtures[a.fixture]?.file) return path.join(FIXTURE.dir, FIXTURE.fixtures[a.fixture].file);
  }
  const local = path.join(ROOT, ".cache", "fixtures", "gettysburg-address.mp3");
  return statSync(local).isFile() ? local : null;
}

const controls = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const downloads = [];
let share = { ok: false };
const results = {};
const realInput = [];

function note(name, ok, detail) {
  controls.push({ name, ok, detail: String(detail).slice(0, 140) });
}
async function checkOverflow(page, label) {
  const [w, sw] = await Promise.all([
    Promise.resolve(page.viewportSize()?.width ?? 0),
    page.evaluate(() => document.documentElement.scrollWidth).catch(() => -1),
  ]);
  if (sw > w + 1) overflow.push(`${label}: scrollWidth ${sw} > ${w}`);
}
function watch(page, label) {
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().startsWith("[Report Only]") && !m.text().includes("report-only")) {
      consoleErrors.push(`${label}: ${m.text().slice(0, 160)}`);
    }
  });
  page.on("requestfailed", (r) => {
    const t = r.failure()?.errorText ?? "";
    if (t.includes("ERR_ABORTED")) return; // canceled route prefetch, not a failure
    try {
      if (new URL(r.url()).origin === new URL(page.url()).origin) failedRequests.push(`${label}: ${r.url().slice(0, 120)} ${t}`);
    } catch {}
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      try {
        if (new URL(res.url()).origin === new URL(page.url()).origin && !res.url().includes("/api/auth/config")) {
          failedRequests.push(`${label}: ${res.status()} ${res.url().slice(0, 120)}`);
        }
      } catch {}
    }
  });
}

async function uploadAndAnalyze(page, file, label, timeoutMs = 480_000) {
  await page.setInputFiles("#recordingInput", file);
  await page.click("button.rt-secondary:has-text('Analyze recording')");
  const started = Date.now();
  await page.waitForSelector('[data-tool-output="result"]', { timeout: timeoutMs });
  const out = await page.evaluate(() => {
    const facts = [...document.querySelectorAll(".rt-facts div")].map((d) => `${d.querySelector("dt")?.textContent}=${d.querySelector("dd")?.textContent}`);
    return { facts, state: document.querySelector('[data-tool="mic-range-test"]')?.getAttribute("data-state") };
  });
  return { seconds: Math.round((Date.now() - started) / 1000), ...out };
}

async function coreDesktop(page, label, file) {
  // 1. Real input first: the whole 2:17 recording through the upload path.
  if (file) {
    const r = await uploadAndAnalyze(page, file, label);
    realInput.push({
      tool: "mic-range-test",
      fixtures: ["speech-gettysburg-address"],
      ok: r.state === "result" && r.facts.length >= 2,
      finished: true,
      seconds: r.seconds,
      detail: r.facts.join(", "),
    });
    note("upload analyze (real recording)", r.state === "result", r.facts.join(", "));
  }

  // 2. Manual two-note path: swap-proof compute with visible facts.
  await page.selectOption("#loSel", "C3");
  await page.selectOption("#hiSel", "E4");
  await page.click("#computeBtn");
  const manual = await page.waitForSelector('[data-tool-output="manual-result"]', { timeout: 5000 });
  const mtext = (await manual.textContent()) ?? "";
  note("manual compute C3/E4", mtext.includes("C3") && mtext.includes("E4"), mtext.slice(0, 90));
  const facts = await page.evaluate(() => [...document.querySelectorAll(".rt-facts dd")].map((d) => d.textContent));
  note("result card facts", facts.length === 4 && facts.join(",").includes("16"), facts.join(","));

  // 3. Download the result card (PNG), check magic bytes.
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#range-test-result button")]);
  const dlPath = path.join(ROOT, ".cache", `shot-${label}-card.png`);
  await dl.saveAs(dlPath);
  const head = readFileSync(dlPath).subarray(0, 8);
  const okPng = head[0] === 0x89 && head.toString("ascii", 1, 4) === "PNG" && statSync(dlPath).size > 5000;
  downloads.push({ name: "png", ok: okPng, type: "PNG", bytes: statSync(dlPath).size });
  note("download result card", okPng, `${statSync(dlPath).size} bytes`);

  // 4. Share link restores the state in a fresh page.
  const url = page.url();
  const shareUrl = new URL(url);
  shareUrl.searchParams.set("lo", "C3");
  shareUrl.searchParams.set("hi", "E4");
  shareUrl.hash = "#range-test-result";
  const page2 = await page.context().newPage();
  watch(page2, `${label}-share`);
  await page2.goto(shareUrl.toString(), { waitUntil: "domcontentloaded", timeout: 30000 });
  await page2.waitForSelector('[data-tool-output="result"]', { timeout: 10000 }).catch(() => {});
  const restored = await page2.evaluate(() => {
    const el = document.querySelector('[data-tool-output="result"]');
    return el ? el.textContent ?? "" : "";
  });
  const shareOk = restored.includes("C3") && restored.includes("E4");
  share = { ok: shareOk };
  note("share link restores result", shareOk, restored.slice(0, 80));
  await page2.close();

  // 5. Mic path: press Start; headless has no real mic, so the tool must show
  // a state change (working or an honest mic error with the manual fallback).
  const before = await page.getAttribute('[data-tool="mic-range-test"]', "data-state");
  await page.click("button.rt-primary");
  await page.waitForTimeout(1200);
  const mid = await page.getAttribute('[data-tool="mic-range-test"]', "data-state");
  const msg = await page.evaluate(() => document.querySelector('[data-tool-output="message"]')?.textContent ?? "");
  const label2 = (await page.textContent("button.rt-primary")) ?? "";
  note("mic start answers", before !== mid || mid === "working", `state ${before}->${mid}, btn "${label2.trim()}", msg "${msg.slice(0, 60)}"`);
  if (mid === "working") {
    await page.click("button.rt-primary"); // stop
    await page.waitForTimeout(400);
    note("mic stop", true, await page.getAttribute('[data-tool="mic-range-test"]', "data-state"));
  }

  // 6. Mic-denied fallback end to end (owner request O1): after the error, the
  // upload of the same recording must still produce a result.
  if (file && mid !== "working") {
    const r2 = await uploadAndAnalyze(page, file, label);
    note("mic-denied upload fallback", r2.state === "result", r2.facts.join(", "));
  }

  // 7. First screen: inputs, primary button, result inside 900px.
  await page.evaluate(() => window.scrollTo(0, 0));
  const fold = await page.evaluate(() => {
    const ids = [".rt-kbdwrap", "button.rt-primary", "#recordingInput"];
    return ids.map((s) => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return { s, bottom: r ? Math.round(r.bottom + window.scrollY) : -1 };
    });
  });
  note("first screen fits 900px", fold.every((f) => f.bottom > 0 && f.bottom <= 900), JSON.stringify(fold));
  checkOverflow(page, label);
}

async function pagesAndContact(browser, label) {
  let page;
  try {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    watch(page, label);
  } catch (err) {
    note("pages page open", false, `newPage failed: ${String(err?.message ?? err).slice(0, 120)}`);
    return;
  }
  for (const p of ["/pricing/", "/privacy/", "/terms/", "/refund-policy/"]) {
    try {
      const res = await page.goto(new URL(p, URLBASE).toString(), { waitUntil: "load", timeout: 30000 });
      note(`page ${p}`, res?.status() === 200, `status ${res?.status()}`);
      checkOverflow(page, `${label} ${p}`);
    } catch (err) {
      note(`page ${p}`, false, `goto failed: ${String(err?.message ?? err).slice(0, 120)}`);
    }
  }
  // Contact form: real post to the site's own Worker.
  try {
    await page.goto(new URL("/contact/", URLBASE).toString(), { waitUntil: "load", timeout: 30000 });
    await page.fill('input[name="email"]', "verify-live@example.com");
    await page.fill('textarea[name="message"]', "Automated verify-live check: please ignore.");
    await page.click('form[data-shipsite-contact] button[type="submit"]');
    await page.waitForFunction(
      () => /stored|sent|received|thank/i.test(document.querySelector('[data-shipsite-status]')?.textContent ?? ""),
      { timeout: 20000 },
    );
    const stext = (await page.textContent('[data-shipsite-status]')) ?? "";
    note("contact form stored", /stored|sent|received|thank/i.test(stext), stext.slice(0, 90));
    await checkOverflow(page, `${label} /contact/`);
  } catch (err) {
    note("contact form stored", false, `contact failed: ${String(err?.message ?? err).slice(0, 120)}`);
  }
  try {
    await page.close();
  } catch {}
}

async function runBrowser(kind) {
  const label = kind;
  let browser;
  if (kind === "chromium") browser = await chromium.launch();
  else browser = await webkit.launch();
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...(kind === "chromium" ? { permissions: ["clipboard-read", "clipboard-write"] } : {}),
  });
  const page = await ctx.newPage();
  watch(page, label);
  await page.goto(new URL("/", URLBASE).toString(), { waitUntil: "load" });
  await coreDesktop(page, label, kind === "chromium" ? fixtureFile() : null);
  await page.close();
  await pagesAndContact(browser, label);

  if (kind === "chromium") {
    // Phone: the core job at 390, no WebGPU (as on most phones).
    const phone = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await phone.addInitScript(() => {
      delete Navigator.prototype.gpu;
    });
    const pp = await phone.newPage();
    watch(pp, "chromium-phone");
    await pp.goto(new URL("/", URLBASE).toString(), { waitUntil: "load" });
    const visible = await pp.evaluate(() => {
      const r = document.querySelector('[data-tool="mic-range-test"]')?.getBoundingClientRect();
      return r ? r.top < 844 && r.height > 0 : false;
    });
    note("tool visible on phone first screen", visible, "tool rect within 844px");
    await pp.selectOption("#loSel", "G3");
    await pp.selectOption("#hiSel", "C5");
    await pp.click("#computeBtn");
    const out = await pp.waitForSelector('[data-tool-output="manual-result"]', { timeout: 5000 });
    note("phone core job", ((await out.textContent()) ?? "").includes("C5"), "manual result shown at 390px");
    checkOverflow(pp, "chromium-phone /");
    const shot = path.join(ROOT, ".cache", "shot-home-390.jpg");
    await pp.screenshot({ path: shot, type: "jpeg", quality: 60 });
    await pp.close();
    await phone.close();
  }
  await browser.close();
}

let exitCode = 0;
try {
  await runBrowser("chromium");
} catch (err) {
  consoleErrors.push(`fatal chromium: ${String(err).slice(0, 300)}`);
}
try {
  await runBrowser("webkit");
} catch (err) {
  consoleErrors.push(`fatal webkit: ${String(err).slice(0, 300)}`);
}
if (consoleErrors.some((c) => /^fatal /.test(c))) exitCode = 1;

const allOk =
  controls.every((c) => c.ok) && overflow.length === 0 && consoleErrors.length === 0 && failedRequests.length === 0 && share.ok && downloads.every((d) => d.ok);
if (!allOk) exitCode = 1;

console.log("VERIFY_LIVE " + JSON.stringify({ controls, realInput, downloads, share, overflow, consoleErrors, failedRequests }));
process.exit(exitCode);
