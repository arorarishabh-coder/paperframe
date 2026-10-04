// Morning briefing (7.6): drawn only 5–9 AM local (tested by moving the test user's time zone), first in the rotation.
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { chromium } from "playwright-core";
import { signInTestUser } from "../lib/test-session.mjs";

const WEB = path.resolve(process.cwd()) + "/";
const req = createRequire(WEB + "package.json");
const { createClient } = req("@supabase/supabase-js");
const { createServerClient } = req("@supabase/ssr");
const WebSocket = req("ws");
const env = Object.fromEntries(
  fs.readFileSync(WEB + ".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
const SHOTS = path.join(process.cwd(), "out") + "/e2e-";
const BASE = process.env.E2E_BASE || "http://127.0.0.1:3002";
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const realtime = { transport: WebSocket };
const admin = createClient(U, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, realtime });
let pass = 0;
let fail = 0;
const check = (n, ok, d = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? `  (${d})` : ""}`);
};

const stamp = Date.now().toString(36);
const users = [];
const emails = [];
async function user(tag) {
  const email = `e2e-morning-${tag}-${stamp}@paperframe.invalid`;
  const password = `Pf-${Math.random()}-X!`;
  await admin.from("allowed_emails").insert({ email, note: "e2e (temporary)" });
  emails.push(email);
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  users.push(data.user.id);
  const jar = new Map();
  const ssr = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { realtime, cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  await signInTestUser(admin, ssr, email);
  return { id: data.user.id, jar, ssr, cookies: [...jar].map(([name, value]) => ({ name, value, domain: new URL(BASE).hostname, path: "/" })), header: [...jar].map(([n, v]) => `${n}=${v}`).join("; ") };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
let deviceId;
const tick = async (force, uid) =>
  fetch(`${BASE}/api/jobs/tick?${new URLSearchParams({ force, user: uid })}`, { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } }).then((r) => r.json());
// A real IANA zone whose local hour right now is `hour` (the morning page only exists 5–9 AM local).
const zoneAt = (hour) =>
  Intl.supportedValuesOf("timeZone").find((z) => Number(new Intl.DateTimeFormat("en-US", { timeZone: z, hour: "numeric", hourCycle: "h23" }).format(new Date())) === hour);
const morningRow = async (uid) => (await admin.from("rendered_pages").select("etag").eq("user_id", uid).eq("page", "morning").maybeSingle()).data;
try {
  const owner = await user("owner");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `morning-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });
  await admin.from("notes").insert({ user_id: owner.id, body: "Morning test note", author: "Tester" });

  const { data: st } = await admin.from("settings").select("page_order, pages_enabled").eq("user_id", owner.id).single();
  check("new users get Morning first and on", st.page_order[0] === "morning" && st.pages_enabled.includes("morning"), st.page_order.join(","));

  const am = zoneAt(7);
  await admin.from("settings").update({ timezone: am }).eq("user_id", owner.id);
  // The claim's own background render (old time zone) may finish after ours and remove the page
  // again; the next tick restores it. Retry a few ticks rather than racing that.
  let drawn = null;
  for (let i = 0; i < 4 && !drawn; i++) {
    await tick("render", owner.id);
    await new Promise((r) => setTimeout(r, 1500));
    drawn = await morningRow(owner.id);
  }
  check(`7 AM (${am}): the Good morning page is drawn`, !!drawn);
  const sync = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  check("...and the frame gets it first", sync.pages?.[0]?.type === "morning", (sync.pages ?? []).map((p) => p.type).join(","));
  const dev = async () => (await admin.from("devices").select("push_page, morning_pushed_on").eq("id", deviceId).single()).data;
  const d1 = await dev();
  check("the frame is asked to jump to Morning once", d1.push_page === "morning" && !!d1.morning_pushed_on, JSON.stringify(d1));
  await admin.from("devices").update({ push_page: "weather" }).eq("id", deviceId); // the owner taps Weather afterwards
  await tick("render", owner.id);
  check("...and not again the same day (a later tap wins)", (await dev()).push_page === "weather");

  // Quiet hours covering now: no jump (it would flash at night).
  const hhmm = (d) => new Intl.DateTimeFormat("en-GB", { timeZone: am, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  await admin.from("devices").update({ morning_pushed_on: null, push_page: null }).eq("id", deviceId);
  await admin.from("settings").update({ quiet_start: hhmm(new Date(Date.now() - 3600e3)), quiet_end: hhmm(new Date(Date.now() + 3600e3)) }).eq("user_id", owner.id);
  await admin.from("rendered_pages").delete().eq("user_id", owner.id).eq("page", "morning");
  await tick("render", owner.id);
  check("no jump during quiet hours", (await dev()).push_page === null);
  await admin.from("settings").update({ quiet_start: null, quiet_end: null }).eq("user_id", owner.id);

  const noon = zoneAt(12);
  await admin.from("settings").update({ timezone: noon }).eq("user_id", owner.id);
  await tick("render", owner.id);
  check(`noon (${noon}): the morning page is gone`, !(await morningRow(owner.id)));

  // The app's Settings lists it with its hours.
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  await p.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  check("Settings lists Morning (5–9 AM) as a page", (await p.getByRole("checkbox", { name: "Morning (5–9 AM)" }).count()) === 1);
  await ctx.close();
} catch (e) {
  fail++;
  console.log("ERROR", e);
} finally {
  await browser.close();
  if (deviceId) await admin.from("devices").delete().eq("id", deviceId);
  for (const id of users) {
    for (const bucket of ["photos", "renders"]) {
      const { data: dirs } = await admin.storage.from(bucket).list(id);
      for (const d of dirs ?? []) {
        const { data: fs2 } = await admin.storage.from(bucket).list(`${id}/${d.name}`);
        if (fs2?.length) await admin.storage.from(bucket).remove(fs2.map((f) => `${id}/${d.name}/${f.name}`));
      }
    }
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
  await admin.from("allowed_emails").delete().in("email", emails);
  await admin.from("rate_events").delete().or(`key.like.register:%,${users.flatMap((u) => [`key.eq.claim:${u}`, `key.eq.push:${u}`]).join(",")}`);
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their renders and frame (morning)`);
}
process.exitCode = fail ? 1 : 0;
