// Notes (7.2): post from the app, family link (no sign-in), link reset, remove, frame render + push.
// Creates a temporary account + frame and removes them. Screenshots go to web/out/e2e-notes-*.png.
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
  const email = `e2e-notes-${tag}-${stamp}@paperframe.invalid`;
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
try {
  const owner = await user("owner");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `notes-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });

  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("dialog", (d) => d.accept()); // confirm() prompts (new link, turn off)
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/notes", { waitUntil: "networkidle" });
  check("Notes is in the app's navigation", (await p.getByRole("link", { name: "Notes" }).getAttribute("aria-current")) === "page");

  // ---------- post from the app
  await p.getByLabel("Note", { exact: true }).fill("Dinner at 7 🍝 leftovers in the fridge");
  await p.getByLabel("From").fill("Tester");
  await p.getByRole("button", { name: "Post to frame" }).click();
  await p.getByRole("status").waitFor();
  const { data: n1 } = await admin.from("notes").select("body, author, via_link, expires_at").eq("user_id", owner.id);
  check("note saved, emoji stripped (no glyph on the panel)", n1?.length === 1 && n1[0].body === "Dinner at 7 leftovers in the fridge" && n1[0].author === "Tester" && !n1[0].via_link, JSON.stringify(n1));
  check("default lifetime is about a week", n1?.[0]?.expires_at && Math.abs(new Date(n1[0].expires_at).getTime() - Date.now() - 7 * 86400e3) < 600e3);
  const rendered = await waitFor(async () => (await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "notes").maybeSingle()).data);
  check("the frame's Notes page is drawn", !!rendered);
  const pushed = await waitFor(async () => (await admin.from("devices").select("push_page").eq("id", deviceId).single()).data?.push_page === "notes");
  check("...and the frame is asked to show it", !!pushed);
  await p.reload({ waitUntil: "networkidle" });
  check("the note is listed under On the frame", (await p.locator("li", { hasText: "Dinner at 7 leftovers in the fridge" }).count()) === 1);
  await p.screenshot({ path: SHOTS + "notes-desktop.png", fullPage: true });

  // ---------- family link
  await p.getByRole("button", { name: "Make a family link" }).click();
  const link = await p.getByRole("textbox", { name: "Family link" }).inputValue();
  check("family link shown once", /\/n\/[A-Za-z0-9_-]{20,40}$/.test(link), link);
  const fam = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); // no cookies: a family member's phone
  const fp = await fam.newPage();
  fp.on("pageerror", (e) => errs.push(e.message));
  await fp.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  check("family page opens without sign-in", (await fp.getByRole("heading", { name: "Leave a note" }).count()) === 1 && !fp.url().includes("/login"));
  await fp.getByLabel("Your name").fill("Grandma");
  await fp.getByLabel("Note", { exact: true }).fill("See you Sunday at 6!");
  await fp.getByRole("button", { name: "Send note" }).click();
  await fp.getByRole("status").waitFor();
  const { data: n2 } = await admin.from("notes").select("body, author, via_link").eq("user_id", owner.id).eq("via_link", true);
  check("family note lands on the owner's frame", n2?.length === 1 && n2[0].author === "Grandma" && n2[0].body === "See you Sunday at 6!", JSON.stringify(n2));
  check("family page: no horizontal overflow on a phone", (await fp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
  await fp.screenshot({ path: SHOTS + "notes-family-mobile.png", fullPage: true });

  const bad = await fam.newPage();
  await bad.goto(BASE + "/n/not-a-real-link-xxxxxxxxxxxx", { waitUntil: "networkidle" });
  check("an unknown link is refused", (await bad.getByText("This link no longer works").count()) === 1 && (await bad.getByRole("button", { name: "Send note" }).count()) === 0);

  await p.getByRole("button", { name: "Make a new link" }).click();
  await p.waitForFunction((old) => document.querySelector('input[aria-label="Family link"]')?.value !== old, link);
  await fp.getByLabel("Note", { exact: true }).fill("Old link test");
  await fp.getByRole("button", { name: "Send note" }).click();
  const refused = await fp.getByRole("alert").filter({ hasText: /\S/ }).first();
  await refused.waitFor();
  const { data: stale } = await admin.from("notes").select("id").eq("user_id", owner.id).eq("body", "Old link test");
  check("a replaced link stops working", (await refused.innerText()).includes("no longer works") && stale?.length === 0, await refused.innerText());
  await p.getByRole("button", { name: "Turn off link" }).click();
  await waitFor(async () => !(await admin.from("note_links").select("user_id").eq("user_id", owner.id).maybeSingle()).data, 10000);
  await fp.reload({ waitUntil: "networkidle" });
  check("a turned-off link stops working", (await fp.getByText("This link no longer works").count()) === 1);
  await fam.close();

  // ---------- remove
  await p.reload({ waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Remove note: See you Sunday at 6!" }).click();
  await waitFor(async () => (await admin.from("notes").select("id").eq("user_id", owner.id).eq("via_link", true)).data?.length === 0, 10000);
  const { data: n3 } = await admin.from("notes").select("body").eq("user_id", owner.id);
  check("a note can be removed", n3?.length === 1, JSON.stringify(n3));

  // ---------- phone layout of the app
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await m.addCookies(owner.cookies);
  const mp = await m.newPage();
  await mp.goto(BASE + "/app/notes", { waitUntil: "networkidle" });
  check("app notes page: no horizontal overflow on a phone", (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
  await mp.screenshot({ path: SHOTS + "notes-mobile.png", fullPage: true });
  await mp.screenshot({ path: SHOTS + "notes-mobile-tabs.png" });
  const tabs = await mp.getByRole("navigation", { name: "Sections" }).getByRole("link").evaluateAll((els) => els.filter((e) => e.offsetParent).map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, l: r.left, r: r.right, h: r.height }; }));
  check("phone tab bar: all 6 sections fit, touch-sized", tabs.length === 6 && tabs.every((t) => t.l >= 0 && t.r <= 390 && t.h >= 44), JSON.stringify(tabs.map((t) => `${t.t}:${Math.round(t.l)}-${Math.round(t.r)}x${Math.round(t.h)}`)));
  await mp.setViewportSize({ width: 320, height: 640 });
  const small = await mp.getByRole("navigation", { name: "Sections" }).getByRole("link").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { r: r.right, over: e.scrollWidth > e.clientWidth + 1 }; }));
  check("smallest phones (320px): tabs fit without clipping", small.every((t) => t.r <= 320 && !t.over) && (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0, JSON.stringify(small));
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
  await admin.from("rate_events").delete().or(`key.like.register:%,key.like.note-ip:%,key.like.note-link:%,${users.flatMap((u) => [`key.eq.claim:${u}`, `key.eq.push:${u}`]).join(",")}`);
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their notes, renders and frame`);
}
process.exitCode = fail ? 1 : 0;
