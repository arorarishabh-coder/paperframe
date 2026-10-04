// iPhone shortcut (sleep + reminders): connect, simulated shortcut syncs, night maths, frame page, refusals, disconnect.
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
  const email = `e2e-iphone-${tag}-${stamp}@paperframe.invalid`;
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
const ingest = (key, body, raw) =>
  fetch(BASE + "/api/apple/ingest", { method: "POST", headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}) }, body: raw ?? JSON.stringify(body) });
const iso = (msAgo) => new Date(Date.now() - msAgo).toISOString();
const H = 3600e3, M = 60e3;
try {
  const owner = await user("owner");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `iphone-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });

  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Connect iPhone" }).click();
  const key = await p.getByRole("textbox", { name: "Shortcut key" }).inputValue();
  const addr = await p.getByRole("textbox", { name: "Sync address" }).inputValue();
  check("Settings shows the key once, the address and the steps", key.length >= 24 && addr.endsWith("/api/apple/ingest") && (await p.getByText("Get Contents of URL").count()) > 0, addr);
  await p.screenshot({ path: SHOTS + "iphone-card.png", fullPage: true });

  // A night as the Watch records it (stages), with the iPhone's overlapping "In Bed"/"Asleep" too, plus an afternoon nap.
  const wake = 1 * H; // woke an hour ago
  const lines = [
    `${iso(wake + 8 * H)}|${iso(wake)}|In Bed`, // iPhone: whole night in bed
    `${iso(wake + 7.5 * H)}|${iso(wake + 6 * H)}|Core`,
    `${iso(wake + 6 * H)}|${iso(wake + 5 * H)}|Deep`,
    `${iso(wake + 5 * H)}|${iso(wake + 4.75 * H)}|Awake`,
    `${iso(wake + 4.75 * H)}|${iso(wake + 3 * H)}|Core`,
    `${iso(wake + 3 * H)}|${iso(wake + 2 * H)}|REM`,
    `${iso(wake + 2 * H)}|${iso(wake)}|Core`,
    `${iso(wake + 7.5 * H)}|${iso(wake + 4.75 * H)}|Asleep`, // iPhone duplicate of the first half
    `${iso(wake + 20 * H)}|${iso(wake + 19.5 * H)}|Asleep`, // yesterday's nap: not the main sleep
  ].join("\n");
  const r1 = await ingest(key, { sleep_raw: lines, reminders_list: "Groceries", reminders_raw: `Milk|\nEggs 🥚|\nCall the plumber|${iso(-5 * H)}\nOld bill|${iso(48 * H)}` });
  const b1 = await r1.json();
  check("the shortcut's sync is accepted and summarised", r1.status === 200 && b1.ok && b1.sleep?.asleep === "7 h 15 m" && b1.reminders === "4 open in Groceries", JSON.stringify(b1));
  const { data: n } = await admin.from("sleep_nights").select("*").eq("user_id", owner.id).single();
  check("night totals: duplicates merged, nap ignored, stages kept", n.asleep_min === 435 && n.deep_min === 60 && n.rem_min === 60 && n.awake_min === 15 && n.in_bed_min === 480, JSON.stringify(n));
  const { data: rl } = await admin.from("reminder_lists").select("list_name, items").eq("user_id", owner.id).single();
  check("reminders stored, emoji stripped, due ones first", rl.items.length === 4 && rl.items.some((i) => i.title === "Eggs") && rl.items[0].due !== null && rl.items[1].due !== null, JSON.stringify(rl.items));

  // A later sync whose window cut off the start of the night must not replace the fuller one.
  const trimmed = lines.split("\n").slice(3).join("\n");
  const bT = await (await ingest(key, { sleep_raw: trimmed })).json();
  const { data: n2 } = await admin.from("sleep_nights").select("asleep_min").eq("user_id", owner.id).single();
  check("a later, trimmed sync keeps the fuller night", n2.asleep_min === 435 && bT.sleep?.kept === "existing (fuller)", JSON.stringify(bT));
  // Dates without times (the iOS switch left off) get a clear hint instead of silence.
  const bD = await (await ingest(key, { sleep_raw: "2026-10-04|2026-10-04|Core" })).json();
  check("date-only sleep lines → hint to turn on ISO 8601 time", typeof bD.sleep === "string" && bD.sleep.includes("Include ISO 8601 Time"), JSON.stringify(bD));
  // Reminders: "|" inside a title, an all-day due date, sorting by due.
  const bR = await (await ingest(key, { reminders_list: "Groceries", reminders_raw: `Milk|\nAsk A|B about the plan|\nPay rent|2026-12-01` })).json();
  const { data: rl2 } = await admin.from("reminder_lists").select("items").eq("user_id", owner.id).single();
  check("'|' in a title kept, all-day due kept as a date, due items first", rl2.items[0].title === "Pay rent" && rl2.items[0].due === "2026-12-01" && rl2.items.some((i) => i.title === "Ask A|B about the plan"), JSON.stringify(rl2.items) + JSON.stringify(bR));

  await tick("render", owner.id);
  const sync = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  check("the frame gets the Reminders page", (sync.pages ?? []).some((pg) => pg.type === "reminders"), (sync.pages ?? []).map((pg) => pg.type).join(","));

  check("a wrong key is refused", (await ingest("x".repeat(32), { sleep_raw: "" })).status === 401);
  check("no key is refused", (await ingest(null, { sleep_raw: "" })).status === 401);
  check("non-JSON is refused with a hint", (await ingest(key, null, "sleep_raw=abc")).status === 400);

  await p.reload({ waitUntil: "networkidle" });
  check("Settings shows the last sync and last night", (await p.getByText(/Last night: 7 h 15 m/).count()) === 1);
  p.on("dialog", (d) => d.accept());
  await p.getByRole("button", { name: "Disconnect" }).click();
  await new Promise((r) => setTimeout(r, 2500));
  check("after Disconnect the key stops working", (await ingest(key, { sleep_raw: "" })).status === 401);
  const { count: left } = await admin.from("sleep_nights").select("*", { count: "exact", head: true }).eq("user_id", owner.id);
  check("...and synced data is deleted", left === 0);

  // iPhone without a Watch: Health only records "In Bed" (and some versions give numeric stages).
  const p2 = await (await browser.newContext({ viewport: { width: 1280, height: 900 } }));
  await p2.addCookies(owner.cookies);
  const pg2 = await p2.newPage();
  pg2.on("dialog", (d) => d.accept());
  await pg2.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  await pg2.getByRole("button", { name: "Connect iPhone" }).click();
  const key2 = await pg2.getByRole("textbox", { name: "Shortcut key" }).inputValue();
  const bI = await (await ingest(key2, { sleep_raw: `${iso(9 * H)}|${iso(1 * H)}|0` })).json();
  check("iPhone-only night (numeric 'In Bed') is kept as time in bed", bI.sleep?.in_bed === "8 h 0 m", JSON.stringify(bI));
  await p2.close();
  await ctx.close();
  check("no page errors", errs.length === 0, errs.join(" | "));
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
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their renders, frame and Apple data`);
}
process.exitCode = fail ? 1 : 0;
