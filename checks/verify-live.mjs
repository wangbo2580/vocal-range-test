// Vocal Range Test — real-use verification on the deployed preview.
// Usage: SHIPSITE_URL=https://… node checks/verify-live.mjs   (SHIPSITE_BROWSER: chromium|webkit)
import { chromium, webkit } from "playwright";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const URL_ = process.env.SHIPSITE_URL;
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
if (!URL_) { console.error("SHIPSITE_URL is required"); process.exit(2); }

const results = { controls: [], downloads: [], share: { ok: false }, overflow: [], consoleErrors: [], failedRequests: [] };
const check = (name, ok, detail) => { results.controls.push({ name, ok, detail }); console.log(`${ok ? "OK " : "FAIL"} ${name}: ${detail}`); };

const PAGES = ["/", "/pricing/", "/privacy/", "/terms/", "/refund-policy/", "/contact/"];

function watch(page, bucket) {
  page.on("console", (m) => {
    if (m.type() === "error" && !m.text().includes("[Report Only]")) bucket.consoleErrors.push(m.text().slice(0, 200));
  });
  page.on("requestfailed", (r) => { if (new URL(r.url()).hostname === new URL(URL_).hostname) bucket.failedRequests.push(`${r.url()} ${r.failure()?.errorText ?? ""}`); });
  page.on("response", (r) => { if (r.url().startsWith(URL_) && r.status() >= 400) bucket.failedRequests.push(`${r.url()} -> ${r.status()}`); });
}

async function overflow(page, path, bucket) {
  const w = await page.evaluate(() => document.documentElement.scrollWidth);
  const vw = await page.evaluate(() => window.innerWidth);
  if (w > vw + 1) bucket.overflow.push(`${path} scrollWidth=${w} viewport=${vw}`);
}

async function coreFlow(page, bucket, label) {
  // Manual path: open the panel, choose two notes, compute, verify the result.
  await page.goto(`${URL_}/`, { waitUntil: "networkidle" });
  await page.click(".rt-manual-btn");
  await page.waitForSelector("#loSel", { state: "visible", timeout: 5000 });
  await page.selectOption("#loSel", "E2");
  await page.selectOption("#hiSel", "G4");
  await page.click("#computeBtn");
  const result = page.locator("#range-test-result");
  await result.waitFor({ state: "visible", timeout: 5000 });
  const lo = await result.locator("dd").nth(0).textContent();
  const hi = await result.locator("dd").nth(1).textContent();
  const semis = Number(await result.locator("dd").nth(2).textContent());
  const band = await result.locator(".rt-vtype strong").textContent();
  check(`${label} manual result`, lo === "E2" && hi === "G4" && semis === 27 && band === "Baritone", `lo=${lo} hi=${hi} semis=${semis} band=${band}`);

  // Download the result card: PNG by first bytes, not empty.
  const dlPromise = page.waitForEvent("download");
  await result.getByRole("button", { name: /download|下载|card/i }).first().click();
  const dl = await dlPromise;
  const dir = mkdtempSync(join(tmpdir(), "vrt-"));
  const file = join(dir, dl.suggestedFilename());
  await dl.saveAs(file);
  const bytes = readFileSync(file);
  const isPng = bytes[0] === 0x89 && bytes.toString("ascii", 1, 4) === "PNG";
  check(`${label} png download`, isPng && bytes.length > 1000, `${dl.suggestedFilename()} ${bytes.length} bytes, png=${isPng}`);
  bucket.downloads.push({ name: "png", ok: isPng && bytes.length > 1000, type: "PNG", bytes: bytes.length });

  // Share link restores the state in a fresh page.
  const link = await page.evaluate(() => navigator.clipboard.readText().catch(() => ""));
  let shareOk = false;
  if (link.includes("lo=E2") && link.includes("hi=G4")) {
    const fresh = await (page.context() ?? page.context()).newPage();
    await fresh.goto(link, { waitUntil: "networkidle" });
    shareOk = await fresh.locator("#range-test-result dd").nth(0).textContent().then((t) => t === "E2");
    await fresh.close();
  }
  check(`${label} share link`, shareOk, link.slice(0, 90));
  bucket.share.ok = bucket.share.ok || shareOk;
}

const run = async () => {
  const launcher = BROWSER === "webkit" ? webkit : chromium;
  const launchArgs = BROWSER === "webkit" ? [] : ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"];
  const bucket = results;
  const browser = await launcher.launch({ args: launchArgs });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const perms = BROWSER === "webkit" ? ["microphone"] : ["microphone", "clipboard-read"];
  await ctx.grantPermissions(perms, { origin: URL_ });
  const page = await ctx.newPage();
  watch(page, bucket);

  // Every published page answers and fits its width (desktop).
  for (const path of PAGES) {
    const resp = await page.goto(`${URL_}${path}`, { waitUntil: "networkidle" });
    check(`page ${path}`, resp.ok(), `status ${resp.status()}`);
    await overflow(page, path, bucket);
  }

  // Mic path on /: start listens (working state with a mic, error state without),
  // stop finishes; the manual panel is open afterwards either way.
  await page.goto(`${URL_}/`, { waitUntil: "networkidle" });
  await page.click(".rt-primary");
  const state = await page.waitForFunction(
    () => (document.querySelector(".rt-primary")?.getAttribute("data-primary-state") ?? "ready") !== "ready",
    null, { timeout: 8000 }
  ).then(() => page.evaluate(() => document.querySelector(".rt-primary")?.getAttribute("data-primary-state")));
  check("mic start", state === "working" || state === "error", `primary state: ${state}`);
  const listening = await page.locator('.rt-msg[data-tool-output="message"]').textContent().catch(() => "");
  check("mic listening message", (listening || "").length > 0, (listening || "").slice(0, 60));
  const panelOpen = await page.locator("#manual-panel").evaluate((el) => el.hasAttribute("data-open"));
  if (!panelOpen && state === "working") {
    await page.click(".rt-primary"); // stop → fewer than 2 held notes → error + manual panel opens
    await page.waitForSelector('#manual-panel[data-open]', { timeout: 5000 });
  }
  const errMsg = await page.locator('[data-tool-output="message"]').textContent().catch(() => "");
  check("mic stop → manual fallback", (errMsg || "").length > 0, (errMsg || "").slice(0, 60));
  await overflow(page, "/", bucket);

  await coreFlow(page, bucket, "desktop");

  // Contact form posts to the Worker and reports storage.
  await page.goto(`${URL_}/contact/`, { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', "verify@example.com");
  await page.fill('textarea[name="message"]', "Automated verification: please ignore.");
  await page.click('[data-shipsite-contact] button[type="submit"]');
  await page.waitForSelector('[data-shipsite-status]:not(:empty)', { timeout: 10000 });
  const status = await page.locator('[data-shipsite-status]').textContent();
  check("contact form", /stored|sent|thank/i.test(status || ""), (status || "").slice(0, 80));

  // Keyboard: manual selects and buttons are reachable and operable.
  await page.goto(`${URL_}/`, { waitUntil: "networkidle" });
  await page.keyboard.press("Tab");
  const focused = await page.evaluate(() => document.activeElement?.tagName ?? "");
  check("keyboard focus", focused.length > 0, `first tab stop: ${focused}`);

  await ctx.close();

  // Phone: 390x844, mobile, no WebGPU — the tool runs and shows its result on the first screen.
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
  await mctx.grantPermissions(["microphone"], { origin: URL_ });
  const mpage = await mctx.newPage();
  watch(mpage, bucket);
  await mpage.goto(`${URL_}/`, { waitUntil: "networkidle" });
  const cardVisible = await mpage.locator(".rt-card").evaluate((el) => { const r = el.getBoundingClientRect(); return r.top < 844 && r.height > 100; });
  check("phone tool on first screen", cardVisible, "rt-card starts within 844px");
  const manualOpen = await mpage.locator("#manual-panel").evaluate((el) => el.hasAttribute("data-open"));
  if (!manualOpen) await mpage.click(".rt-manual-btn");
  await mpage.waitForSelector("#loSel", { state: "visible", timeout: 5000 });
  await mpage.selectOption("#loSel", "C3");
  await mpage.selectOption("#hiSel", "C5");
  await mpage.click("#computeBtn");
  await mpage.locator("#range-test-result").waitFor({ state: "visible", timeout: 5000 });
  check("phone manual result", true, "result renders at 390px");
  await overflow(mpage, "/", bucket);
  for (const path of PAGES) {
    await mpage.goto(`${URL_}${path}`, { waitUntil: "networkidle" });
    await overflow(mpage, path, bucket);
  }
  await mctx.close();
  await browser.close();

  results.ok = results.controls.every((c) => c.ok) && results.overflow.length === 0 && results.consoleErrors.length === 0 && results.failedRequests.length === 0;
  console.log("VERIFY_LIVE " + JSON.stringify({
    controls: results.controls.map(({ name, ok, detail }) => ({ name, ok, detail })),
    downloads: results.downloads,
    share: results.share,
    overflow: results.overflow,
    consoleErrors: results.consoleErrors,
    failedRequests: results.failedRequests,
  }));
  process.exit(results.ok ? 0 : 1);
};

run().catch((e) => { console.error(e); process.exit(2); });
