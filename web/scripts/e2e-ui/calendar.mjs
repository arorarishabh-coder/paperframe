// Calendar (7.9): Calendars card in Settings, real Google ICS link (US holidays), refresh job,
// Agenda page render + sync, remove. Temporary account + frame, removed after.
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
const HOLIDAYS = "https://calendar.google.com/calendar/ical/en.usa%23holiday%40group.v.calendar.google.com/public/basic.ics";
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
  const email = `e2e-calendar-${tag}-${stamp}@paperframe.invalid`;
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
const waitFor = async (fn, ms = 30000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 1000));
  }
  return null;
};
// A scoped job run for the test user only (never touches real users' data).
const tick = async (force, uid) =>
  fetch(`${BASE}/api/jobs/tick?${new URLSearchParams({ force, user: uid })}`, { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } }).then((r) => r.json());
try {
  const owner = await user("owner");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `calendar-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });

  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  const card = p.locator("section", { has: p.getByRole("heading", { name: "Calendars" }) });
  check("Settings has a Calendars card", (await card.count()) === 1);

  // Links from anywhere but Google / iCloud / Outlook are refused (no fetching arbitrary hosts).
  await card.getByLabel("Name").fill("Bad");
  await card.getByLabel("Private calendar link").fill("https://example.invalid/cal.ics");
  await card.getByRole("button", { name: "Add calendar" }).click();
  await card.getByRole("alert").waitFor();
  check("a non-calendar host is refused", (await card.getByRole("alert").innerText()).includes("Google Calendar, iCloud or Outlook"));
  const { count: none } = await admin.from("calendar_feeds").select("id", { count: "exact", head: true }).eq("user_id", owner.id);
  check("DB: nothing saved for a refused link", none === 0);

  // A real public Google calendar (US holidays), pasted as webcal:// the way Apple shares links.
  await card.getByLabel("Name").fill("Holidays");
  await card.getByLabel("Private calendar link").fill(HOLIDAYS.replace("https://", "webcal://"));
  await card.getByRole("button", { name: "Add calendar" }).click();
  await card.getByRole("status").waitFor({ timeout: 45000 });
  const added = await card.getByRole("status").innerText();
  check("calendar added", added.startsWith("Added:"), added);
  const { data: feeds } = await admin.from("calendar_feeds").select("id, label, url, last_ok_at").eq("user_id", owner.id);
  check("DB: one feed, webcal stored as https", feeds?.length === 1 && feeds[0].url === HOLIDAYS && !!feeds[0].last_ok_at, JSON.stringify(feeds?.map((f) => f.label)));
  const { data: evs } = await admin.from("calendar_events").select("title, all_day, day").eq("user_id", owner.id);
  check("real events stored (all-day holidays, by date)", (evs?.length ?? 0) >= 1 && evs.every((e) => e.all_day && /^\d{4}-\d{2}-\d{2}$/.test(e.day)), `${evs?.length} events: ${evs?.map((e) => e.title).slice(0, 3).join(", ")}`);

  await card.getByLabel("Private calendar link").fill(HOLIDAYS);
  await card.getByRole("button", { name: "Add calendar" }).click();
  await card.getByRole("alert").waitFor();
  check("the same calendar can't be added twice", (await card.getByRole("alert").innerText()).includes("already added"));

  // The 15-minute job refreshes it (scoped to this user).
  await admin.from("calendar_events").delete().eq("feed_id", feeds[0].id);
  await tick("calendar", owner.id);
  const { count: again } = await admin.from("calendar_events").select("id", { count: "exact", head: true }).eq("feed_id", feeds[0].id);
  check("the calendar job re-fetches events", again === evs.length, `${again} vs ${evs.length}`);

  // Timed events today + tomorrow (stand-ins, so the page is tested whatever the holidays are).
  const soon = (h) => new Date(Date.now() + h * 3600e3).toISOString();
  await admin.from("calendar_events").insert([
    { feed_id: feeds[0].id, user_id: owner.id, title: "Team standup", location: "Zoom", start_at: soon(1), end_at: soon(1.5) },
    { feed_id: feeds[0].id, user_id: owner.id, title: "Finished already", start_at: soon(-3), end_at: soon(-2) },
    { feed_id: feeds[0].id, user_id: owner.id, title: "Dentist", start_at: soon(26), end_at: soon(27) },
  ]);
  await tick("render", owner.id);
  const rendered = await waitFor(async () => (await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "agenda").maybeSingle()).data, 20000);
  check("the frame's Agenda page is drawn", !!rendered);
  const sync = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  const types = (sync.pages ?? []).map((pg) => pg.type);
  check("the frame receives the Agenda page early in the rotation", types.includes("agenda") && types.indexOf("agenda") <= 1, types.join(","));

  await p.reload({ waitUntil: "networkidle" });
  const row = await card.getByRole("list", { name: "Your calendars" }).innerText();
  check("card lists the calendar with source + count, never the link", row.includes("Holidays") && row.includes("Google") && !row.includes("calendar.google.com"), row.replace(/\s+/g, " "));
  check("the link never reaches the page HTML", !(await p.content()).includes("holiday%40group"));
  await card.screenshot({ path: SHOTS + "calendar-card.png" });

  await card.getByRole("button", { name: "Remove Holidays" }).click();
  await card.getByRole("status").waitFor({ timeout: 20000 });
  const { count: left } = await admin.from("calendar_events").select("id", { count: "exact", head: true }).eq("user_id", owner.id);
  const { count: fleft } = await admin.from("calendar_feeds").select("id", { count: "exact", head: true }).eq("user_id", owner.id);
  check("removing a calendar removes its link and events", left === 0 && fleft === 0);
  await tick("render", owner.id);
  const gone = await waitFor(async () => !(await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "agenda").maybeSingle()).data, 20000);
  check("no events: the Agenda page leaves the frame", !!gone);

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.addCookies(owner.cookies);
  const mp = await m.newPage();
  await mp.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  check("phone: no horizontal overflow", (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
  await mp.locator("#cal-h").scrollIntoViewIfNeeded();
  await mp.screenshot({ path: SHOTS + "calendar-phone.png" });
  await m.close();
  await ctx.close();
  check("no page errors / CSP violations", errs.length === 0, errs.join(" | "));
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
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their calendars, renders and frame`);
}
process.exitCode = fail ? 1 : 0;
