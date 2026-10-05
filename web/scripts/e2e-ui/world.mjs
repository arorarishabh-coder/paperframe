// World Clock: places in Settings (validated, ordered), the page on the frame with one ticking
// clock overlay per place (each in its own zone), and removal. Temporary account + frame, removed after.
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
  const email = `e2e-world-${tag}-${stamp}@paperframe.invalid`;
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
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `world-test-${stamp}`, agent_version: "0.2.1" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });

  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/settings", { waitUntil: "networkidle" });
  const card = p.locator("section", { has: p.getByRole("heading", { name: "World Clock" }) });
  check("Settings has a World Clock card", (await card.count()) === 1);

  await card.getByRole("button", { name: "Add a place" }).click();
  await card.getByRole("button", { name: "Save places" }).click();
  await card.getByRole("alert").waitFor();
  check("a place that wasn't picked is refused", (await card.getByRole("alert").innerText()).includes("search for a city or country"));

  // Search by city (Mumbai) and by country (Sweden), as people think of places.
  await card.getByLabel("Place 1: city or country").fill("Mumbai");
  await card.getByRole("list", { name: "Matches for place 1" }).getByRole("button", { name: /^Mumbai, .*India/ }).first().click();
  await card.getByRole("button", { name: "Add a place" }).click();
  await card.getByLabel("Place 2: city or country").fill("Sweden");
  await card.getByRole("list", { name: "Matches for place 2" }).getByRole("button", { name: /^Sweden/ }).first().click();
  await card.getByLabel("Place 2 name on the frame").fill("Family in Sweden");
  check("each place shows where it is and its time now", /India · now \w{3} \d{1,2}:\d{2}/.test(await card.innerText()));
  await card.getByRole("button", { name: "Move place 2 up" }).click();
  await card.getByRole("button", { name: "Save places" }).click();
  await card.getByRole("status").waitFor();
  const { data: s } = await admin.from("settings").select("world_clocks, page_order").eq("user_id", owner.id).single();
  check("places saved in order with the right zones (Sweden → Stockholm, Mumbai → Kolkata)", s.world_clocks.map((w) => `${w.label}|${w.tz}`).join() === "Family in Sweden|Europe/Stockholm,Mumbai|Asia/Kolkata", JSON.stringify(s.world_clocks));
  check("World Clock sits after Home in the rotation", s.page_order.indexOf("world") === s.page_order.indexOf("home") + 1, s.page_order.join(","));

  await tick("render", owner.id);
  const rendered = await waitFor(async () => (await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "world").maybeSingle()).data, 20000);
  check("the frame's World Clock page is drawn", !!rendered);
  const sync = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  const world = (sync.pages ?? []).find((x) => x.type === "world");
  const ov = world?.items?.[0]?.overlays ?? [];
  check("the frame gets one ticking clock per place, each in its zone", ov.length === 2 && ov[0].tz === "Europe/Stockholm" && ov[1].tz === "Asia/Kolkata" && ov.every((o) => o.kind === "clock" && o.box.length === 4), JSON.stringify(ov.map((o) => o.tz)));
  if (world?.items?.[0]) {
    const img = Buffer.from(await (await fetch(`${BASE}${world.items[0].image_url}`, { headers: { Authorization: `Bearer ${reg.device_token}` } })).arrayBuffer());
    fs.writeFileSync(SHOTS + "world-frame.png", img);
    check("World Clock bitmap downloads (800x480)", img.length > 1000 && img.readUInt32BE(16) === 800 && img.readUInt32BE(20) === 480);
  }
  await card.screenshot({ path: SHOTS + "world-card.png" });

  await p.reload({ waitUntil: "networkidle" });
  for (let i = 0; i < 2; i++) await card.getByRole("button", { name: "Remove place 1" }).click();
  await card.getByRole("button", { name: "Save places" }).click();
  await card.getByRole("status").waitFor();
  await tick("render", owner.id);
  const gone = await waitFor(async () => !(await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "world").maybeSingle()).data, 20000);
  check("no places: the page leaves the frame", !!gone);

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
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their places, renders and frame (world clock)`);
}
process.exitCode = fail ? 1 : 0;
