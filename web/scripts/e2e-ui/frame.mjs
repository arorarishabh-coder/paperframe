// Home -> Frame card: "Show on frame" page buttons (push with a page) and plain Push now.
// Creates a temporary account + frame and removes them. Screenshots go to web/out/e2e-frame-card-*.png.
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
  const email = `e2e-frame-${tag}-${stamp}@paperframe.invalid`;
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
const waitGone = async (fn, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end && !(await fn())) await new Promise((r) => setTimeout(r, 500));
};
try {
  const owner = await user("owner");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `frame-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });
  await admin.from("devices").update({ last_sync_at: new Date().toISOString(), current_page: "home" }).eq("id", deviceId);
  // Every page has a bitmap (only those get a button). Rows only: the preview images may 404, that's fine here.
  await admin.from("rendered_pages").delete().eq("user_id", owner.id);
  const { error: seedErr } = await admin.from("rendered_pages").insert(
    ["home", "weather", "photos", "portfolio", "news"].map((page) => ({ user_id: owner.id, page, item_id: page, etag: `e2e-${page}-${stamp}`, image_path: `${owner.id}/e2e/${page}.png` })),
  );
  if (seedErr) throw seedErr;

  const errs = [];
  for (const [label, viewport] of [["desktop", { width: 1280, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: label === "mobile" ? 2 : 1 });
    await ctx.addCookies(owner.cookies);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
    await p.goto(BASE + "/app", { waitUntil: "networkidle" });
    const group = p.getByRole("group", { name: "Show on frame" });
    const names = await group.getByRole("button").allInnerTexts();
    check(`${label}: a Show-on-frame button per enabled page`, names.join(",") === "Home,Weather,Photo,Portfolio,Briefing", names.join(","));
    check(`${label}: the page on the glass is marked`, (await group.getByRole("button", { name: "Home" }).getAttribute("aria-pressed")) === "true");
    check(`${label}: no horizontal overflow`, (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
    const box = await group.getByRole("button", { name: "Photo" }).boundingBox();
    check(`${label}: buttons are touch-sized`, box && box.height >= 44, box && `${box.height}px`);
    if (label === "desktop") {
      await group.getByRole("button", { name: "Photo" }).click();
      await p.getByRole("status").waitFor();
      check("tapping Photo confirms in the card", /Photo appears within a minute/.test(await p.getByRole("status").innerText()));
      const { data: d } = await admin.from("devices").select("push_page, push_requested_at").eq("id", deviceId).single();
      check("…and queues the page for the frame", d.push_page === "photos" && !!d.push_requested_at, JSON.stringify(d));
      await p.getByRole("button", { name: "Push now" }).click();
      await p.getByText("Your frame redraws within a minute.").waitFor();
      const { data: d2 } = await admin.from("devices").select("push_page").eq("id", deviceId).single();
      check("plain Push now clears the page request", d2.push_page === null);
    }
    await p.locator("section", { has: p.locator("#device-h") }).screenshot({ path: SHOTS + `frame-card-${label}.png` });
    await ctx.close();
  }
  // Frame Wi-Fi + offline warning (2026-10-04).
  {
    await admin.from("devices").update({ last_sync_at: new Date(Date.now() - 3 * 3600e3).toISOString(), net: { state: "offline", ssid: null, signal: null, known: ["Home"], power: "Power supply dipped since the last restart" } }).eq("id", deviceId);
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    await ctx.addCookies(owner.cookies);
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errs.push(e.message));
    await p.goto(BASE + "/app", { waitUntil: "networkidle" });
    const alert = await p.getByRole("alert").first().innerText();
    check("an offline frame is called out with what to do", alert.includes("hasn't checked in since") && alert.includes("wall charger"), alert.slice(0, 80));
    check("a weak power supply is called out", (await p.getByText("Power supply dipped since the last restart").count()) === 1);
    await p.getByText("Frame Wi-Fi").click();
    check("the frame's known networks are listed", (await p.getByText(/Networks the frame knows: Home/).count()) === 1);
    await p.getByLabel("Network name").fill("Lake House");
    await p.getByLabel("Network password").fill("short");
    await p.getByRole("button", { name: "Add network" }).click();
    await p.getByText(/8 to 63 characters/).waitFor();
    check("a too-short password is refused", true);
    await p.getByLabel("Network password").fill("lakepass1");
    await p.getByRole("button", { name: "Add network" }).click();
    await p.getByRole("status").waitFor();
    const { data: w } = await admin.from("wifi_requests").select("ssid, psk_enc, status").eq("device_id", deviceId);
    check("the network is queued for the frame with the password encrypted", w?.length === 1 && w[0].ssid === "Lake House" && w[0].status === "pending" && /^v1\./.test(w[0].psk_enc) && !w[0].psk_enc.includes("lakepass1"));
    await p.reload({ waitUntil: "networkidle" });
    await p.getByText("Frame Wi-Fi").click();
    check("it shows as waiting for the frame", (await p.getByText("Lake House: waiting for the frame").count()) === 1);
    check("phone: no horizontal overflow with the Wi-Fi panel open", (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
    await p.locator("section", { has: p.locator("#device-h") }).screenshot({ path: SHOTS + "frame-card-offline-wifi.png" });
    await p.getByRole("button", { name: "Remove" }).first().click();
    await waitGone(async () => !(await admin.from("wifi_requests").select("id").eq("device_id", deviceId)).data?.length);
    check("a waiting network can be removed", !(await admin.from("wifi_requests").select("id").eq("device_id", deviceId)).data?.length);
    await ctx.close();
  }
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
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their renders and frame`);
}
process.exitCode = fail ? 1 : 0;
