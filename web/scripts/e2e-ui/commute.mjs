// Commute (7.4): Places card in Settings, drive times (real if the server has GOOGLE_MAPS_API_KEY),
// Commute page render + sync, stale times hide it, remove. Temporary account + frame, removed after.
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
  const email = `e2e-commute-${tag}-${stamp}@paperframe.invalid`;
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
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `commute-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });

  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  const card = p.locator("section", { has: p.getByRole("heading", { name: "Places" }) });
  check("Settings has a Places card", (await card.count()) === 1);

  // Saving a place without a home is refused.
  await card.getByLabel("Place 1 name").fill("Office");
  await card.getByLabel("Place 1 address").fill("Dallas Love Field, Dallas, TX");
  await card.getByRole("button", { name: "Save places" }).click();
  await card.getByRole("alert").waitFor();
  check("a place needs a home address first", (await card.getByRole("alert").innerText()).includes("home address"));

  await card.getByLabel("Home address").fill("Coppell Town Center, Coppell, TX");
  await card.getByRole("button", { name: "Add a place" }).click();
  await card.getByLabel("Place 2 name").fill("School");
  await card.getByLabel("Place 2 address").fill("Coppell High School, Coppell, TX");
  await card.getByRole("button", { name: "Save places" }).click();
  await card.getByRole("status").waitFor({ timeout: 45000 });
  const saved = await card.getByRole("status").innerText();
  check("places saved", saved.startsWith("Saved."), saved);
  const live = saved.includes("on your frame"); // the server has a Google Maps key
  const { data: rows } = await admin.from("places").select("id, kind, label, address, position").eq("user_id", owner.id).order("position");
  check("DB: home + 2 places in order", rows?.map((r) => `${r.kind}:${r.label}`).join(",") === "home:Home,place:Office,place:School", JSON.stringify(rows));

  if (!live) {
    // No key on this server: stand in for the commute job so the render path is still tested.
    const now = new Date().toISOString();
    await admin.from("commute_times").upsert(rows.filter((r) => r.kind === "place").map((r, i) => ({ place_id: r.id, user_id: owner.id, minutes: 20 + i, typical_minutes: 15, distance_m: 12000, via: "TX-121 S", fetched_at: now })));
  }
  const { data: times } = await admin.from("commute_times").select("minutes, via").eq("user_id", owner.id);
  check(live ? "real drive times fetched with traffic (Google Routes)" : "drive times in place (stand-in, no key)", times?.length === 2 && times.every((t) => t.minutes > 0), JSON.stringify(times));

  await tick("render", owner.id);
  const rendered = await waitFor(async () => (await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "commute").maybeSingle()).data, 20000);
  check("the frame's Commute page is drawn", !!rendered);
  const sync = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  check("the frame receives the Commute page", (sync.pages ?? []).some((pg) => pg.type === "commute"), (sync.pages ?? []).map((pg) => pg.type).join(","));

  // Stale times (overnight) drop the page.
  await admin.from("commute_times").update({ fetched_at: new Date(Date.now() - 3 * 3600e3).toISOString() }).eq("user_id", owner.id);
  await tick("render", owner.id);
  const gone = await waitFor(async () => !(await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "commute").maybeSingle()).data, 20000);
  check("stale drive times take the page off the frame", !!gone);

  await p.reload({ waitUntil: "networkidle" });
  check("saved places come back in the form", (await card.getByLabel("Place 2 address").inputValue()) === "Coppell High School, Coppell, TX");
  await card.screenshot({ path: SHOTS + "commute-places.png" });
  await card.getByRole("button", { name: "Remove place 2" }).click();
  await card.getByRole("button", { name: "Save places" }).click();
  await card.getByRole("status").waitFor({ timeout: 45000 });
  const { data: after } = await admin.from("places").select("label").eq("user_id", owner.id).eq("kind", "place");
  check("a place can be removed", after?.length === 1 && after[0].label === "Office", JSON.stringify(after));

  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.addCookies(owner.cookies);
  const mp = await m.newPage();
  await mp.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  check("phone: no horizontal overflow", (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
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
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their places, renders and frame`);
}
process.exitCode = fail ? 1 : 0;
