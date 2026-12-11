// Minimal Edge driver over the DevTools protocol (Node's built-in WebSocket).
import { spawn } from "node:child_process";
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
export const BASE = "http://localhost:3100";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const USERS = { student: [12, "student2@test.com"], mariam: [11, "student@test.com"], salma: [13, "s3@demo.test"], adam: [14, "s4@demo.test"], teacher: [3, "teacher@test.com"], teacher2: [4, "omar@demo.test"], owner: [2, "owner@demo.test"], operator: [1, "operator@demo.test"], judge6: [61, "judge6@nabta.test"] };
const b64 = (s) => Buffer.from(s).toString("base64url");
export function cookie(user) {
  const [n, email] = USERS[user], id = "d0000000-0000-4000-8000-" + String(n).padStart(12, "0"), exp = Math.floor(Date.now() / 1000) + 86400;
  const token = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: id, role: "authenticated", email, exp, aud: "authenticated" }))}.demo`;
  return "base64-" + b64(JSON.stringify({ access_token: token, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: "demo-" + id, user: { id, aud: "authenticated", role: "authenticated", email } }));
}

// Each run uses a throwaway Edge profile (about 0.4 GB). Edge can still hold files when close() runs,
// and a crashed test never reaches close(), so profiles piled up in %TEMP% (229 of them, 56 GB, Dec 2026).
// Remove leftovers from earlier runs at start (older than 10 minutes, so a parallel run is not touched),
// and retry the removal of this run's profile after Edge has exited.
function removeOldProfiles() {
  for (const name of readdirSync(tmpdir())) {
    if (!name.startsWith("nabta-edge-")) continue;
    const full = join(tmpdir(), name);
    try { if (Date.now() - statSync(full).mtimeMs > 10 * 60_000) rmSync(full, { recursive: true, force: true, maxRetries: 3 }); } catch {}
  }
}

export async function browser() {
  removeOldProfiles();
  const dir = mkdtempSync(join(tmpdir(), "nabta-edge-")), port = 9333;
  const proc = spawn(EDGE, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, "--no-first-run", "--disable-gpu", "--hide-scrollbars", "--lang=en-US",
    // Headless Edge can stop painting frames; React reveals streamed content on a frame, so keep it painting.
    "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "about:blank"], { stdio: "ignore" });
  let target;
  for (let i = 0; i < 60 && !target; i++) { await wait(250); try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {} }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let n = 0; const pending = new Map(), errors = [], inflight = new Map();
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) { const p = pending.get(d.id); pending.delete(d.id); if (p) { if (d.error) p.reject(new Error(d.error.message)); else p.resolve(d.result); } }
    if (d.method === "Network.requestWillBeSent") inflight.set(d.params.requestId, { url: d.params.request.url, at: Date.now() });
    if (d.method === "Network.loadingFinished" || d.method === "Network.loadingFailed") inflight.delete(d.params.requestId);
    if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  };
  // Every request has a time limit: headless Edge can leave a capture unanswered forever, and a
  // check that hangs says nothing. A late answer after the limit is ignored.
  const send = (method, params = {}, timeoutMs = 60000) => new Promise((resolve, reject) => {
    const id = ++n;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`CDP timeout after ${timeoutMs} ms: ${method}`)); }, timeoutMs);
    pending.set(id, { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } });
    ws.send(JSON.stringify({ id, method, params }));
  });
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  // Headless Edge can pick up the Windows display languages a while after start (on an Arabic
  // system: "ar,en-US,…"), and NABTA follows Accept-Language on a first visit. Pin English so
  // the English checks stay English; `acceptLanguage()` below changes it on purpose.
  await send("Network.setExtraHTTPHeaders", { headers: { "Accept-Language": "en-US,en;q=0.9" } });
  let metrics = null;
  const api = {
    send, errors, inflight,
    async size(w, h, dpr = 1) { metrics = { width: w, height: h, deviceScaleFactor: dpr, mobile: w < 768 }; await send("Emulation.setDeviceMetricsOverride", metrics); },
    async login(user, { locale } = {}) {
      await send("Network.clearBrowserCookies");
      if (user) await send("Network.setCookie", { name: "sb-127-auth-token", value: cookie(user), url: BASE });
      if (locale) await api.locale(locale);
    },
    /** Sets the interface language cookie (nabta_locale), as the language switcher does. */
    async locale(l) { await send("Network.setCookie", { name: "nabta_locale", value: l, url: BASE }); },
    /** Overrides Accept-Language for the next requests (first-visit default without a cookie). */
    async acceptLanguage(value) { await send("Network.setExtraHTTPHeaders", { headers: { "Accept-Language": value } }); },
    async go(url, ms = 900) { await send("Page.navigate", { url: url.startsWith("http") || url.startsWith("file") ? url : BASE + url }); await wait(400); for (let i = 0; i < 60; i++) { if (await api.eval("document.readyState") === "complete") break; await wait(150); } await wait(ms); await api.frame(); },
    /** Forces one painted frame (a tiny screenshot), so requestAnimationFrame work runs even if headless stopped painting. */
    async frame() { try { await send("Page.captureScreenshot", { format: "jpeg", quality: 1, clip: { x: 0, y: 0, width: 1, height: 1, scale: 1 } }, 10000); } catch { /* a frame that does not come is not an error */ } await wait(150); },
    async eval(expression) { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; },
    async shot(file, { full = false, format = "png" } = {}) {
      const options = { format, ...(format === "jpeg" ? { quality: 92 } : {}) };
      let data;
      if (full && metrics) {
        // captureBeyondViewport shifts right-to-left pages sideways (the sidebar falls outside the
        // image), so grow the viewport to the page's height, capture it, then restore the size.
        // If that capture does not answer in time, fall back to the plain full-page capture.
        const { cssContentSize: s } = await send("Page.getLayoutMetrics");
        const height = Math.min(Math.ceil(s.height), 6000);
        try {
          if (height > metrics.height) { await send("Emulation.setDeviceMetricsOverride", { ...metrics, height }); await wait(300); }
          ({ data } = await send("Page.captureScreenshot", options, 20000));
        } catch {
          data = null;
        } finally {
          if (height > metrics.height) await send("Emulation.setDeviceMetricsOverride", metrics);
        }
        if (!data) ({ data } = await send("Page.captureScreenshot", { ...options, captureBeyondViewport: true, clip: { x: 0, y: 0, width: s.width, height, scale: 1 } }, 30000));
      } else {
        let clip;
        if (full) { const { cssContentSize: s } = await send("Page.getLayoutMetrics"); clip = { x: 0, y: 0, width: s.width, height: Math.min(s.height, 6000), scale: 1 }; }
        ({ data } = await send("Page.captureScreenshot", { ...options, captureBeyondViewport: full, ...(clip ? { clip } : {}) }));
      }
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(data, "base64"));
    },
    async close() { try { await send("Browser.close"); } catch {} proc.kill();
      for (let i = 0; i < 10; i++) { await wait(500); try { rmSync(dir, { recursive: true, force: true }); break; } catch {} } },
  };
  return api;
}
