// Minimal Edge driver over the DevTools protocol (Node's built-in WebSocket).
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
export const BASE = "http://localhost:3100";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export const USERS = { student: [12, "student2@test.com"], mariam: [11, "student@test.com"], salma: [13, "s3@demo.test"], adam: [14, "s4@demo.test"], teacher: [3, "teacher@test.com"], owner: [2, "owner@demo.test"], operator: [1, "operator@demo.test"] };
const b64 = (s) => Buffer.from(s).toString("base64url");
export function cookie(user) {
  const [n, email] = USERS[user], id = "d0000000-0000-4000-8000-" + String(n).padStart(12, "0"), exp = Math.floor(Date.now() / 1000) + 86400;
  const token = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64(JSON.stringify({ sub: id, role: "authenticated", email, exp, aud: "authenticated" }))}.demo`;
  return "base64-" + b64(JSON.stringify({ access_token: token, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: "demo-" + id, user: { id, aud: "authenticated", role: "authenticated", email } }));
}

export async function browser() {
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
    if (d.id) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.reject(new Error(d.error.message)) : p.resolve(d.result); }
    if (d.method === "Network.requestWillBeSent") inflight.set(d.params.requestId, { url: d.params.request.url, at: Date.now() });
    if (d.method === "Network.loadingFinished" || d.method === "Network.loadingFailed") inflight.delete(d.params.requestId);
    if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { pending.set(++n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  const api = {
    send, errors, inflight,
    async size(w, h, dpr = 1) { await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: w < 768 }); },
    async login(user) { await send("Network.clearBrowserCookies"); if (user) await send("Network.setCookie", { name: "sb-127-auth-token", value: cookie(user), url: BASE }); },
    async go(url, ms = 900) { await send("Page.navigate", { url: url.startsWith("http") || url.startsWith("file") ? url : BASE + url }); await wait(400); for (let i = 0; i < 60; i++) { if (await api.eval("document.readyState") === "complete") break; await wait(150); } await wait(ms); await api.frame(); },
    /** Forces one painted frame (a tiny screenshot), so requestAnimationFrame work runs even if headless stopped painting. */
    async frame() { await send("Page.captureScreenshot", { format: "jpeg", quality: 1, clip: { x: 0, y: 0, width: 1, height: 1, scale: 1 } }); await wait(150); },
    async eval(expression) { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; },
    async shot(file, { full = false, format = "png" } = {}) {
      let clip;
      if (full) { const { cssContentSize: s } = await send("Page.getLayoutMetrics"); clip = { x: 0, y: 0, width: s.width, height: Math.min(s.height, 6000), scale: 1 }; }
      const { data } = await send("Page.captureScreenshot", { format, ...(format === "jpeg" ? { quality: 92 } : {}), captureBeyondViewport: full, ...(clip ? { clip } : {}) });
      mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, Buffer.from(data, "base64"));
    },
    async close() { try { await send("Browser.close"); } catch {} proc.kill(); await wait(800); try { rmSync(dir, { recursive: true, force: true }); } catch {} },
  };
  return api;
}
