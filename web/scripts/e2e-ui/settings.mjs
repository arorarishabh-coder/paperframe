// Settings screen: save → DB → frame sync, validation, invite list, account deletion.
// Needs the server started with the test admin allowed, e.g.
//   ADMIN_EMAILS="you@x.com,e2e-settings-admin@paperframe.invalid" NEXT_DIST_DIR=.next-e2e npx next start -p 3002
// Creates temporary accounts/data and removes them. Screenshots go to web/out/e2e-*.png.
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
const admin = createClient(U, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false }, realtime: { transport: WebSocket } });
let pass = 0;
let fail = 0;
const check = (n, ok, d = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? `  (${d})` : ""}`);
};

const email = "e2e-settings-admin@paperframe.invalid";
const password = `Pf-${Math.random()}-X!`;
const FRIEND = "friend-e2e@paperframe.invalid";
const { data: existing } = await admin.auth.admin.listUsers();
for (const u of existing.users.filter((x) => x.email === email)) await admin.auth.admin.deleteUser(u.id);
const { data: cu } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Settings Tester" } });
const uid = cu.user.id;
let deviceId;
let deviceToken;
let friendId;
let friendDevice;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
try {
  const jar = new Map();
  const ssr = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    realtime: { transport: WebSocket },
    cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) },
  });
  await signInTestUser(admin, ssr, email);
  const cookies = [...jar].map(([name, value]) => ({ name, value, domain: "127.0.0.1", path: "/" }));
  const cookieHeader = [...jar].map(([n, v]) => `${n}=${v}`).join("; ");

  // A frame on this account, to confirm settings reach the device.
  const reg = await (
    await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `settings-test-${Date.now()}`, panel: "ws75v2", agent_version: "0.1.0" }) })
  ).json();
  deviceId = reg.device_id;
  deviceToken = reg.device_token;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookieHeader }, body: JSON.stringify({ code: reg.claim_code }) });

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(cookies);
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  await p.screenshot({ path: SHOTS + "settings-top.png" });
  check("Save starts disabled (nothing changed)", await p.getByRole("button", { name: "Save settings" }).isDisabled());

  // City search → pick.
  await p.getByLabel("Search for a city").fill("Coppell");
  await p.getByRole("button", { name: "Search", exact: true }).click();
  await p.getByRole("button", { name: "Use this" }).first().waitFor({ timeout: 15000 });
  const firstPlace = (await p.locator("[class*=listRow] span").first().textContent()).trim();
  await p.getByRole("button", { name: "Use this" }).first().click();
  check("city picked from search results", (await p.textContent("body")).includes(`Currently: ${firstPlace}`), firstPlace);

  await p.getByLabel("Temperature").selectOption("metric");
  await p.getByRole("button", { name: "Move Photos up" }).click();
  await p.getByRole("checkbox", { name: "Briefing" }).uncheck();
  await p.getByLabel("Change the photo every (minutes)").fill("5");
  await p.getByRole("checkbox", { name: /Quiet hours/ }).check();
  await p.getByLabel("From").fill("22:00");
  await p.getByLabel("Until").fill("06:30");
  await p.getByLabel("Tone").selectOption("calm");
  await p.getByRole("checkbox", { name: "TechCrunch" }).uncheck();
  check("unsaved-changes hint shows", (await p.textContent("body")).includes("You have unsaved changes"));
  await p.getByRole("button", { name: "Save settings" }).click();
  await p.getByText("Saved.", { exact: false }).waitFor({ timeout: 15000 });
  await p.screenshot({ path: SHOTS + "settings-saved.png", fullPage: true });

  const { data: s } = await admin.from("settings").select("*").eq("user_id", uid).single();
  check("DB: city + coordinates + timezone", s.city === firstPlace && s.lat && s.lon && s.timezone === "America/Chicago", `${s.city} | ${s.lat},${s.lon} | ${s.timezone}`);
  check("DB: units metric", s.units === "metric");
  check("DB: photos moved above weather", s.page_order.join(",") === "morning,agenda,day,meds,home,world,photos,weather,portfolio,sports,events,news,word,idiom,history,poem,sky,notes,commute,reminders", s.page_order.join(","));
  check("DB: Briefing disabled", !s.pages_enabled.includes("news"));
  check("DB: photo interval 5 min", s.photo_interval_sec === 300);
  check("DB: quiet hours 22:00–06:30", s.quiet_start?.startsWith("22:00") && s.quiet_end?.startsWith("06:30"));
  check("DB: tone calm", s.ai_tone === "calm");
  const { data: prefs } = await admin.from("news_prefs").select("source, enabled").eq("user_id", uid);
  check("DB: TechCrunch off, the other sources on", prefs.length === 12 && prefs.find((x) => x.source === "techcrunch")?.enabled === false && prefs.filter((x) => x.enabled).length === 11, JSON.stringify(prefs.filter((x) => !x.enabled)));

  const m = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${deviceToken}` } })).json();
  // Only pages with content are sent; those that are must follow the new order, without the Briefing.
  const sent = m.pages.map((x) => x.type);
  const order = ["home", "photos", "weather", "portfolio"];
  check("frame sync: configured order, Briefing skipped", !sent.includes("news") && sent.every((t, i) => i === 0 || order.indexOf(t) > order.indexOf(sent[i - 1])), sent.join(","));

  // Categories: business only (user request 2026-10-04).
  await p.locator("section", { has: p.getByRole("heading", { name: "News categories" }) }).screenshot({ path: SHOTS + "settings-news.png" });
  for (const c of ["World", "US", "Technology", "Science"]) {
    const box = p.getByRole("checkbox", { name: `${c} news` });
    if (await box.isChecked()) await box.click();
  }
  await p.getByRole("button", { name: "Save settings" }).click();
  let onNow = [];
  for (let i = 0; i < 20; i++) {
    const { data: prefs2 } = await admin.from("news_prefs").select("source, enabled").eq("user_id", uid);
    onNow = prefs2.filter((x) => x.enabled).map((x) => x.source).sort();
    if (onNow.length === 5) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  check("categories: Business only → only the 5 business sources on", onNow.join(",") === "bbc-business,cnbc-business,guardian-business,marketwatch,npr-business", onNow.join(","));
  check(
    "frame sync: quiet hours, time zone, photo interval",
    m.config.quiet_hours?.start === "22:00" && m.config.timezone === "America/Chicago",
  );

  // Server-side validation.
  await p.getByLabel("Change the photo every (minutes)").fill("0");
  await p.getByRole("button", { name: "Save settings" }).click();
  await p.locator("[role=alert][class*=error]").waitFor();
  check("invalid photo interval is rejected with a clear message", (await p.locator("[role=alert][class*=error]").textContent()).includes("1–240"), await p.locator("[role=alert][class*=error]").textContent());
  const { data: s2 } = await admin.from("settings").select("photo_interval_sec").eq("user_id", uid).single();
  check("…and nothing was saved", s2.photo_interval_sec === 300);
  await p.getByLabel("Change the photo every (minutes)").fill("5");

  // People (owner) card.
  await p.getByLabel("Email to invite").fill(FRIEND);
  await p.getByRole("textbox", { name: "Note", exact: true }).fill("Test friend");
  await p.getByRole("button", { name: "Invite" }).click();
  await p.getByText(FRIEND).waitFor();
  check("invite added (DB)", !!(await admin.from("allowed_emails").select("email").eq("email", FRIEND).maybeSingle()).data);
  // The friend signs up and connects a frame; removing their invite must release it (D10).
  const { data: fu } = await admin.auth.admin.createUser({ email: FRIEND, password: `Pf-${Math.random()}-X!`, email_confirm: true });
  friendId = fu.user.id;
  const freg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `friend-frame-${Date.now()}`, agent_version: "0.1.0" }) })).json();
  friendDevice = freg.device_id;
  await admin.from("devices").update({ user_id: friendId, claimed_at: new Date().toISOString(), claim_code: null, claim_expires_at: null }).eq("id", friendDevice);
  p.once("dialog", (d) => d.accept());
  await p.locator("[class*=listRow]", { hasText: FRIEND }).getByRole("button", { name: "Remove" }).click();
  await p.getByText(FRIEND).waitFor({ state: "detached" });
  check("invite removed (DB)", !(await admin.from("allowed_emails").select("email").eq("email", FRIEND).maybeSingle()).data);
  const { data: fdev } = await admin.from("devices").select("user_id, claim_code").eq("id", friendDevice).single();
  check("removing the invite released their frame with a new code (D10)", fdev.user_id === null && /^\d{6}$/.test(fdev.claim_code ?? ""));

  // Mobile layout.
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await mctx.addCookies(cookies);
  const mp = await mctx.newPage();
  await mp.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  await mp.screenshot({ path: SHOTS + "settings-mobile.png" });
  check("mobile: no horizontal overflow", (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
  await mctx.close();

  // Delete account (with a stored photo to wipe).
  await admin.storage.from("photos").upload(`${uid}/x/original.jpg`, Buffer.from([0xff, 0xd8, 0xff]), { contentType: "image/jpeg" });
  await p.getByRole("button", { name: "Delete account…" }).click();
  await p.getByLabel('Type "delete" to confirm').fill("delete");
  await p.getByRole("button", { name: "Delete my account" }).click();
  await p.waitForURL(/\/login/, { timeout: 20000 });
  check("delete account → back to the login page", p.url().includes("/login"));
  const { data: gone } = await admin.auth.admin.getUserById(uid);
  check("account deleted", !gone?.user);
  check("settings rows gone (cascade)", ((await admin.from("settings").select("user_id").eq("user_id", uid)).data ?? []).length === 0);
  const photoFiles = await admin.storage.from("photos").list(`${uid}/x`);
  check("stored photos wiped", (photoFiles.data ?? []).length === 0);
  const { data: dev } = await admin.from("devices").select("user_id, claim_code").eq("id", deviceId).single();
  check("frame released with a new code", dev.user_id === null && /^\d{6}$/.test(dev.claim_code ?? ""));
  check("no page errors / CSP violations", errs.length === 0, errs.join(" | "));
} finally {
  await browser.close();
  if (deviceId) await admin.from("devices").delete().eq("id", deviceId);
  if (friendDevice) await admin.from("devices").delete().eq("id", friendDevice);
  if (friendId) await admin.auth.admin.deleteUser(friendId).catch(() => {});
  await admin.from("allowed_emails").delete().in("email", [FRIEND, email]); // the test admin is auto-added as an owner
  await admin.auth.admin.deleteUser(uid).catch(() => {});
  for (const page of ["morning", "agenda", "day", "meds", "home", "world", "weather", "photos", "portfolio", "sports", "events", "news", "word", "idiom", "history", "poem", "sky", "notes", "commute", "reminders"]) {
    const { data } = await admin.storage.from("renders").list(`${uid}/${page}`);
    if (data?.length) await admin.storage.from("renders").remove(data.map((f) => `${uid}/${page}/${f.name}`));
  }
  await admin.from("rate_events").delete().or(`key.like.register:%,key.eq.claim:${uid}`);
  console.log(`\n${pass} passed, ${fail} failed · test account + frame cleaned up`);
}
process.exitCode = fail ? 1 : 0;
