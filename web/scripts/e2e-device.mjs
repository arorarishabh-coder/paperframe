// End-to-end: the real Pi agent (device/) against the real device API + Supabase.
// Uses two throwaway test accounts and removes everything it creates.
// Usage: start a server (e.g. port 3001), then:  E2E_BASE=http://127.0.0.1:3001 node scripts/e2e-device.mjs
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import WebSocket from "ws";
import { signInTestUser } from "./lib/test-session.mjs";

// Plain Node 20 has no global WebSocket, which supabase-js needs (Next.js supplies one in the app).
const realtime = { transport: WebSocket };

const BASE = process.env.E2E_BASE || "http://127.0.0.1:3001";
const env = Object.fromEntries(
  fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL, ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const admin = createClient(URL_, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, realtime });

let pass = 0, fail = 0;
const check = (name, ok, detail = "") => { if (ok) pass++; else fail++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- test accounts with real session cookies (exactly what the browser would send)
const stamp = Date.now().toString(36);
const users = [];
const invited = [];
async function testUser(tag, invite = true) {
  const email = `e2e-${tag}-${stamp}@paperframe.invalid`, password = `Pf-${stamp}-${Math.random().toString(36).slice(2)}!`;
  if (invite) { await admin.from("allowed_emails").insert({ email, note: "e2e (temporary)" }); invited.push(email); }
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  users.push(data.user.id);
  const jar = new Map();
  const ssr = createServerClient(URL_, ANON, { realtime, cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))) } });
  await signInTestUser(admin, ssr, email);
  return { id: data.user.id, cookie: [...jar].map(([n, v]) => `${n}=${v}`).join("; ") };
}
const post = (p, body, cookie) => fetch(BASE + p, { method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pf-e2e-"));
let agent;
let deviceId = null; // the one frame this test creates; cleanup deletes only it
try {
  const u1 = await testUser("owner"), u2 = await testUser("other"), stranger = await testUser("stranger", false);

  // ---------- 1. the real agent boots and registers
  agent = spawn("python", ["-m", "paperframe"], {
    cwd: path.join(process.cwd(), "..", "device"),
    env: { ...process.env, PAPERFRAME_CONFIG: path.join(tmp, "none.toml"), PAPERFRAME_SERVER: BASE, PAPERFRAME_DISPLAY: "mock", PAPERFRAME_STATE_DIR: path.join(tmp, "state"), PAPERFRAME_MOCK_OUT: path.join(tmp, "frames"), PAPERFRAME_NET_RUN: path.join(tmp, "run"), PAPERFRAME_NETD_STATE: path.join(tmp, "netd") },
  });
  let log = "";
  agent.stdout.on("data", (d) => (log += d));
  agent.stderr.on("data", (d) => (log += d));
  const statePath = path.join(tmp, "state", "state.json");
  for (let i = 0; i < 40 && !fs.existsSync(statePath); i++) await sleep(500);
  await sleep(1500);
  const st = JSON.parse(fs.readFileSync(statePath, "utf8"));
  check("agent registered and shows a claim code", /^\d{6}$/.test(st.claim_code ?? ""), `code ${st.claim_code}`);
  check("claim screen drawn (full refresh)", fs.readdirSync(path.join(tmp, "frames")).some((f) => f.includes("full")));
  deviceId = st.device_id;
  const token = st.token;
  const devHeaders = { Authorization: `Bearer ${token}` };
  const { data: row } = await admin.from("devices").select("id, token_hash, user_id").eq("id", st.device_id).single();
  check("server stores only the token hash", row && row.token_hash !== token && row.token_hash.length === 64 && row.user_id === null);

  // ---------- 2. claiming
  check("wrong code is refused", (await post("/api/device/claim", { code: "000000" === st.claim_code ? "111111" : "000000" }, u1.cookie)).status === 404);
  check("claim without signing in is refused", (await post("/api/device/claim", { code: st.claim_code })).status === 401);
  const unclaimedImg = await fetch(`${BASE}/api/device/image/home/home`, { headers: devHeaders });
  check("unclaimed device gets no images", unclaimedImg.status === 403);
  const claim = await post("/api/device/claim", { code: st.claim_code }, u1.cookie);
  check("owner claims the frame with its code", claim.status === 200, `HTTP ${claim.status}`);
  check("the same code can't be reused by another account", (await post("/api/device/claim", { code: st.claim_code }, u2.cookie)).status === 404);

  // ---------- 3. the agent picks up the claim (unclaimed poll = 10 s) and shows pages
  let current = null;
  for (let i = 0; i < 60 && !current; i++) {
    await sleep(1000);
    current = (await admin.from("devices").select("current_page").eq("id", st.device_id).single()).data?.current_page;
  }
  check("agent synced, downloaded pages and acked what's on the glass", !!current, `showing ${current}`);
  const frames = fs.readdirSync(path.join(tmp, "frames")).filter((f) => f.startsWith("frame-"));
  check("page frames were drawn after the claim screen", frames.length >= 2, `${frames.length} refreshes`);
  const cached = fs.readdirSync(path.join(tmp, "state", "cache"));
  const expected = (await (await fetch(`${BASE}/api/device/sync`, { headers: { Authorization: `Bearer ${st.token}` } })).json()).pages.reduce((n, p) => n + p.items.length, 0);
  check("every page bitmap in the manifest is cached on the device", cached.length === expected && expected >= 1, `${cached.length}/${expected} files`);

  // ---------- 4. contract details against the real server
  const s1 = await fetch(`${BASE}/api/device/sync`, { headers: devHeaders });
  const manifest = await s1.json();
  // A new account has no city, holdings or photos yet: only pages with real content are sent, Home first.
  const types = manifest.pages?.map((p) => p.type) ?? [];
  check("sync lists only pages with content, Home first", types[0] === "home" && !types.includes("weather") && !types.includes("portfolio") && !types.includes("photos"), types.join(","));
  check("Home carries the clock overlay", manifest.pages.find((p) => p.type === "home").items[0].overlays[0]?.kind === "clock");
  check("claimed frames check in every 60 s", manifest.config.poll_sec === 60);
  const s2 = await fetch(`${BASE}/api/device/sync`, { headers: { ...devHeaders, "If-None-Match": s1.headers.get("etag") } });
  check("unchanged manifest answers 304", s2.status === 304);
  check("unknown token is rejected", (await fetch(`${BASE}/api/device/sync`, { headers: { Authorization: "Bearer not-a-real-token-xxxxxxxxxxxx" } })).status === 401);

  // ---------- 4b. Wi-Fi for a move: app → server (encrypted) → this frame only → netd → result back, password wiped
  {
    const { createCipheriv, randomBytes } = await import("node:crypto");
    const key = Buffer.from(env.CALENDAR_TOKEN_KEY, "base64");
    const iv = randomBytes(12);
    const c = createCipheriv("aes-256-gcm", key, iv);
    const ct = Buffer.concat([c.update("lakepass1", "utf8"), c.final()]);
    const enc = ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(".");
    const { data: req } = await admin.from("wifi_requests").insert({ user_id: u1.id, device_id: st.device_id, ssid: "Lake House", psk_enc: enc }).select("id").single();
    const wsync = await (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).json();
    check("the frame's sync carries the new network (decrypted, its own only)", wsync.config.wifi_add?.length === 1 && wsync.config.wifi_add[0].ssid === "Lake House" && wsync.config.wifi_add[0].psk === "lakepass1");
    const reqDir = path.join(tmp, "state", "wifi-requests");
    let queued = false;
    for (let i = 0; i < 80 && !queued; i++) {
      await sleep(1000);
      queued = fs.existsSync(path.join(reqDir, `${req.id}.json`));
    }
    check("the agent queued it for the Wi-Fi service (owner-only file)", queued);
    // Stand in for paperframe-netd (root): save the network, delete the password file, leave a result.
    fs.rmSync(path.join(reqDir, `${req.id}.json`), { force: true });
    fs.mkdirSync(path.join(tmp, "run", "wifi-results"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "run", "wifi-results", `${req.id}.json`), JSON.stringify({ id: req.id, ok: true, error: null }));
    let row = null;
    for (let i = 0; i < 80 && row?.status !== "saved"; i++) {
      await sleep(1000);
      row = (await admin.from("wifi_requests").select("status, psk_enc").eq("id", req.id).single()).data;
    }
    check("the frame reported it saved, and the server wiped the password", row?.status === "saved" && row?.psk_enc === null, JSON.stringify(row));
    const after = await (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).json();
    check("a saved network is never sent again", !after.config.wifi_add);
    const forged = await fetch(`${BASE}/api/device/ack`, { method: "POST", headers: { ...devHeaders, "Content-Type": "application/json" }, body: JSON.stringify({ page: "home", net: { state: "online", ssid: "x".repeat(500), signal: 999, known: ["a", 5], password: "leak" } }) });
    const dev = (await admin.from("devices").select("net").eq("id", st.device_id).single()).data;
    check("the frame's report is whitelisted (no extra fields, bounded)", forged.status === 204 && dev.net.ssid.length === 64 && dev.net.signal === null && !("password" in dev.net) && dev.net.known.length === 1);
  }

  // ---------- 4c. remote management: commands ride the check-in; results come back in the ack
  {
    const { data: cmds } = await admin.from("device_commands").insert([
      { device_id: st.device_id, user_id: u1.id, kind: "refresh" },
      { device_id: st.device_id, user_id: u1.id, kind: "reboot" },
    ]).select("id, kind");
    const refresh = cmds.find((c) => c.kind === "refresh"), reboot = cmds.find((c) => c.kind === "reboot");
    let row = null;
    for (let i = 0; i < 90 && row?.status !== "done"; i++) {
      await sleep(1000);
      row = (await admin.from("device_commands").select("status, result").eq("id", refresh.id).single()).data;
    }
    check("a Refresh command reaches the frame and comes back done", row?.status === "done" && row.result === "redrawn", JSON.stringify(row));
    const cmdFile = path.join(tmp, "state", "commands", `${reboot.id}.json`);
    check("a Reboot command is handed to the root service (id + kind only)", fs.existsSync(cmdFile) && Object.keys(JSON.parse(fs.readFileSync(cmdFile, "utf8"))).join() === "id,kind");
    // Stand in for paperframe-netd: it rebooted and left its result where the agent reads it.
    fs.rmSync(cmdFile, { force: true });
    fs.mkdirSync(path.join(tmp, "netd", "command-results"), { recursive: true });
    fs.writeFileSync(path.join(tmp, "netd", "command-results", `${reboot.id}.json`), JSON.stringify({ id: reboot.id, ok: true, result: "rebooted" }));
    row = null;
    for (let i = 0; i < 90 && row?.status !== "done"; i++) {
      await sleep(1000);
      row = (await admin.from("device_commands").select("status, result").eq("id", reboot.id).single()).data;
    }
    row = (await admin.from("device_commands").select("status, result").eq("id", reboot.id).single()).data;
    check("the root service's result reaches the app", row?.status === "done" && row.result === "rebooted", JSON.stringify(row));
    const health = (await admin.from("devices").select("health").eq("id", st.device_id).single()).data?.health;
    check("the frame reports its health", health && typeof health.at === "string");
    const upd = await fetch(`${BASE}/api/device/update`, { headers: devHeaders });
    const rel = await upd.json();
    const blob = Buffer.from(await (await fetch(`${BASE}${rel.url}`)).arrayBuffer());
    check("the update endpoint names the current release, and its bundle matches the checksum", upd.status === 200 && createHash("sha256").update(blob).digest("hex") === rel.sha256 && blob.length === rel.size, `${rel.version} ${blob.length} B`);
    check("an unknown frame can't ask for updates", (await fetch(`${BASE}/api/device/update`, { headers: { Authorization: "Bearer not-a-real-token-xxxxxxxxxxxx" } })).status === 401);
  }

  // ---------- 5. isolation between accounts
  const other = createServerClient(URL_, ANON, { realtime, cookies: { getAll: () => u2.cookie.split("; ").map((c) => ({ name: c.slice(0, c.indexOf("=")), value: c.slice(c.indexOf("=") + 1) })), setAll: () => {} } });
  const { data: seen } = await other.from("devices").select("id");
  check("another account can't see the frame", (seen ?? []).length === 0);
  check("another account can't download its log", (await fetch(`${BASE}/api/device/log?id=${st.device_id}`, { headers: { Cookie: u2.cookie } })).status === 404);
  check("another account can't disconnect it", (await post("/api/device/unclaim", { id: st.device_id }, u2.cookie)).status === 404);
  check("another account can't push my frame", (await post("/api/device/push", { id: st.device_id }, u2.cookie)).status === 404);
  check("owner pushes the frame", (await post("/api/device/push", { id: st.device_id }, u1.cookie)).status === 200);
  const pushed = await (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).json();
  check("the push reaches the frame's next sync", typeof pushed.config.push_id === "string" && pushed.config.push_id !== manifest.config.push_id);
  check("a plain push names no page", pushed.config.push_page === null);
  check("an unknown page is refused", (await post("/api/device/push", { id: st.device_id, page: "nope" }, u1.cookie)).status === 400);
  const target = pushed.pages.at(-1)?.type; // a page the frame actually has
  check("owner asks the frame to show a page", (await post("/api/device/push", { id: st.device_id, page: target }, u1.cookie)).status === 200);
  const shown = await (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).json();
  check("the page request reaches the frame", !!target && shown.config.push_page === target && shown.config.push_id !== pushed.config.push_id, target);
  const missing = ["home", "weather", "photos", "portfolio", "news"].find((p) => !shown.pages.some((x) => x.type === p));
  if (missing) {
    await post("/api/device/push", { id: st.device_id, page: missing }, u1.cookie);
    const none = await (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).json();
    check("a page the frame doesn't have is never named", none.config.push_page === null, missing);
  }
  const logRes = await fetch(`${BASE}/api/device/log?id=${st.device_id}`, { headers: { Cookie: u1.cookie } });
  check("owner downloads the frame's log", logRes.status === 200 && (await logRes.text()).includes("paperframe"));

  // ---------- 5b. invite list: an uninvited account is shut out everywhere
  const sApp = await fetch(`${BASE}/app`, { headers: { Cookie: stranger.cookie }, redirect: "manual" });
  check("uninvited account is turned away from the app", sApp.status === 307 && (sApp.headers.get("location") ?? "").includes("/auth/denied"));
  const sDenied = await fetch(`${BASE}/auth/denied`, { headers: { Cookie: stranger.cookie }, redirect: "manual" });
  check("…signed out with the 'private' message", (sDenied.headers.get("location") ?? "").includes("/login?error=private"));
  const { data: gone } = await admin.auth.admin.getUserById(stranger.id);
  check("…and the stray auto-created account is deleted", !gone?.user);
  check("uninvited account can't claim frames", (await post("/api/device/claim", { code: "123456" }, stranger.cookie)).status !== 200);

  // ---------- 6. disconnect → device shows a fresh code
  check("owner disconnects the frame", (await post("/api/device/unclaim", { id: st.device_id }, u1.cookie)).status === 200);
  const after = await (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).json();
  check("disconnected frame is told to show a new code", after.claimed === false && /^\d{6}$/.test(after.claim_code) && after.claim_code !== st.claim_code);
  check("disconnected frame gets no images", (await fetch(`${BASE}/api/device/image/home/home`, { headers: devHeaders })).status === 403);

  // ---------- 7. re-registering (e.g. someone who knows the serial) never inherits an owner
  await post("/api/device/claim", { code: after.claim_code }, u1.cookie);
  const hw = (await admin.from("devices").select("hw_id").eq("id", st.device_id).single()).data.hw_id;
  const hijack = await (await post("/api/device/register", { hw_id: hw, panel: "ws75v2", agent_version: "x" })).json();
  const hs = await (await fetch(`${BASE}/api/device/sync`, { headers: { Authorization: `Bearer ${hijack.device_token}` } })).json();
  check("re-registering a claimed serial yields an unclaimed device, no pages", hs.claimed === false && !hs.pages);
  check("…and the old token stops working", (await fetch(`${BASE}/api/device/sync`, { headers: devHeaders })).status === 401);
  if (fail) console.log("\n--- agent log ---\n" + log.slice(-3000));
} catch (e) {
  fail++;
  console.log("ERROR", e);
} finally {
  agent?.kill();
  // ---------- cleanup: everything this test created
  for (const id of users) {
    const { data: files } = await admin.from("rendered_pages").select("image_path").eq("user_id", id);
    if (files?.length) await admin.storage.from("renders").remove(files.map((f) => f.image_path));
  }
  if (deviceId) await admin.from("devices").delete().eq("id", deviceId);
  for (const id of users) await admin.auth.admin.deleteUser(id).catch(() => {});
  if (invited.length) await admin.from("allowed_emails").delete().in("email", invited);
  await admin.from("rate_events").delete().or(`key.like.register:%,${users.flatMap((u) => [`key.eq.claim:${u}`, `key.eq.push:${u}`]).join(",")}`);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts and their frames`);
  process.exitCode = fail ? 1 : 0;
}
