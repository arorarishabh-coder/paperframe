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

// Draws a few strokes on the drawing pad like a finger would.
async function scribble(page) {
  const box = await page.getByRole("img", { name: /Drawing pad/ }).boundingBox();
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  for (const stroke of [[[0.2, 0.3], [0.35, 0.7], [0.5, 0.3]], [[0.6, 0.3], [0.6, 0.7]], [[0.7, 0.5], [0.85, 0.5]]]) {
    await page.mouse.move(...at(...stroke[0]));
    await page.mouse.down();
    for (const pt of stroke.slice(1)) await page.mouse.move(...at(...pt), { steps: 8 });
    await page.mouse.up();
  }
}
const tick = async (force, uid) =>
  fetch(`${BASE}/api/jobs/tick?${new URLSearchParams({ force, user: uid })}`, { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } }).then((r) => r.json());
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

  // ---------- two-way notes: seen on the frame (no button), and a reply from the app
  await fp.reload({ waitUntil: "networkidle" });
  await fp.getByRole("heading", { name: "Your recent notes" }).waitFor();
  check("the sender's phone lists the note as not on the frame yet", (await fp.getByText(/not on the frame yet/).count()) >= 1);
  const { data: famNote } = await admin.from("notes").select("id, created_at").eq("user_id", owner.id).eq("body", "See you Sunday at 6!").single();
  await waitFor(async () => {
    const r = (await admin.from("rendered_pages").select("rendered_at").eq("user_id", owner.id).eq("page", "notes").maybeSingle()).data;
    return r && new Date(r.rendered_at) >= new Date(famNote.created_at);
  });
  const ackNotes = (etag) => fetch(BASE + "/api/device/ack", { method: "POST", headers: { Authorization: `Bearer ${reg.device_token}`, "Content-Type": "application/json" }, body: JSON.stringify({ page: "notes", item_id: "notes", etag }) });
  await ackNotes("an-older-cached-picture");
  check("an older cached Notes picture doesn't count as seen", !(await admin.from("notes").select("seen_at").eq("id", famNote.id).single()).data?.seen_at);
  const { data: rp } = await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "notes").single();
  await ackNotes(rp.etag);
  const seen = (await admin.from("notes").select("seen_at").eq("id", famNote.id).single()).data;
  check("showing the current Notes page marks the note seen (no button)", !!seen?.seen_at);
  await p.reload({ waitUntil: "networkidle" });
  const item = p.locator("li", { hasText: "See you Sunday at 6!" });
  check("the owner sees 'On the frame since'", (await item.getByText(/On the frame since/).count()) === 1);
  await item.getByRole("button", { name: /^Reply to Grandma/ }).click();
  await item.getByLabel("Reply to Grandma").fill("Can't wait! 🍰 Bring the pie");
  await item.getByRole("button", { name: "Send reply" }).click();
  await item.getByText(/Can't wait! Bring the pie/).waitFor();
  check("the owner's reply is saved (emoji stripped)", (await admin.from("note_replies").select("body").eq("note_id", famNote.id)).data?.[0]?.body === "Can't wait! Bring the pie");
  await fp.reload({ waitUntil: "networkidle" });
  await fp.getByText(/Can't wait! Bring the pie/).waitFor({ timeout: 15000 });
  check("the family member sees 'seen' and the reply on their link page", (await fp.getByText(/on the frame since/).count()) >= 1 && (await fp.getByText(/replied ·/).count()) === 1);
  const other = await fam.newPage();
  await other.goto(link.replace(/^https?:\/\/[^/]+/, BASE), { waitUntil: "networkidle" });
  await other.evaluate(() => localStorage.setItem("paperframe-sent-notes", JSON.stringify(["00000000-0000-4000-8000-000000000000"])));
  await other.reload({ waitUntil: "networkidle" });
  check("a phone only sees the notes it sent (not every note on the frame)", (await other.getByText(/Your recent notes/).count()) === 0);
  await fp.screenshot({ path: SHOTS + "notes-family-twoway.png", fullPage: true });
  await fp.getByRole("button", { name: "Draw", exact: true }).click();
  await scribble(fp);
  const posted = fp.waitForResponse((r) => r.request().method() === "POST");
  await fp.getByRole("button", { name: "Send note" }).click();
  await posted;
  await fp.getByRole("button", { name: "Send note" }).waitFor();
  const famErr = (await fp.getByRole("alert").count()) ? await fp.getByRole("alert").first().innerText() : "";
  const { data: famDoodle } = await admin.from("notes").select("body, doodle_path").eq("user_id", owner.id).not("doodle_path", "is", null);
  check("family member can send a drawing (no caption needed)", famDoodle?.length === 1 && famDoodle[0].body === "" && famDoodle[0].doodle_path.startsWith(`${owner.id}/doodles/`), JSON.stringify(famDoodle) + famErr);
  if (famDoodle?.[0]) {
    const { data: file } = await admin.storage.from("photos").download(famDoodle[0].doodle_path);
    const png = file ? Buffer.from(await file.arrayBuffer()) : Buffer.alloc(0);
    check("drawing stored as a 750x450 PNG", png.length > 100 && png.readUInt32BE(16) === 750 && png.readUInt32BE(20) === 450, `${png.length} B`);
  }
  await fp.screenshot({ path: SHOTS + "notes-family-mobile.png", fullPage: true });

  await fp.getByRole("button", { name: "Write", exact: true }).click();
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

  // ---------- draw from the app
  await p.reload({ waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Draw", exact: true }).click();
  await scribble(p);
  await p.getByLabel("Caption (optional)").fill("Love you");
  await p.getByRole("button", { name: "Post to frame" }).click();
  await p.getByRole("status").waitFor();
  const { data: mine } = await admin.from("notes").select("id, body, doodle_path").eq("user_id", owner.id).eq("body", "Love you");
  check("owner posts a drawing with a caption", mine?.length === 1 && !!mine[0].doodle_path, JSON.stringify(mine));
  await tick("render", owner.id);
  const sync = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  const notesPage = (sync.pages ?? []).find((x) => x.type === "notes");
  if (notesPage?.items?.[0]) {
    const img = Buffer.from(await (await fetch(`${BASE}${notesPage.items[0].image_url}`, { headers: { Authorization: `Bearer ${reg.device_token}` } })).arrayBuffer());
    fs.writeFileSync(SHOTS + "notes-frame-drawings.png", img);
    check("Notes bitmap downloads (800x480)", img.length > 1000 && img.readUInt32BE(16) === 800 && img.readUInt32BE(20) === 480);
  }
  check("the frame gets a Notes page with the drawings", !!notesPage, (sync.pages ?? []).map((x) => x.type).join(","));
  await p.reload({ waitUntil: "networkidle" });
  check("drawings show as images in the app", (await p.getByRole("img", { name: /^Drawing/ }).count()) >= 2);

  // ---------- remove → history → save / show again / delete
  await p.getByRole("button", { name: "Remove note: See you Sunday at 6!" }).click();
  await waitFor(async () => !!(await admin.from("notes").select("removed_at").eq("user_id", owner.id).eq("body", "See you Sunday at 6!").single()).data?.removed_at, 10000);
  await p.reload({ waitUntil: "networkidle" });
  const history = p.getByRole("list", { name: "Past notes" });
  check("a removed note moves to History", (await history.getByText("See you Sunday at 6!").count()) === 1);
  await history.getByRole("button", { name: "Save note: See you Sunday at 6!" }).click();
  await waitFor(async () => (await admin.from("notes").select("saved").eq("user_id", owner.id).eq("body", "See you Sunday at 6!").single()).data?.saved === true, 10000);
  check("a past note can be saved", true);
  await p.reload({ waitUntil: "networkidle" });
  await p.getByRole("list", { name: "Past notes" }).getByRole("button", { name: "Show again: See you Sunday at 6!" }).click();
  const back = await waitFor(async () => {
    const r = (await admin.from("notes").select("removed_at, expires_at").eq("user_id", owner.id).eq("body", "See you Sunday at 6!").single()).data;
    return r && !r.removed_at && r.expires_at ? r : null;
  }, 10000);
  check("Show again puts it back on the frame for a day", !!back && Math.abs(new Date(back.expires_at).getTime() - Date.now() - 86400e3) < 600e3);
  await p.reload({ waitUntil: "networkidle" });
  await p.getByRole("button", { name: "Remove note: Love you" }).click();
  await waitFor(async () => !!(await admin.from("notes").select("removed_at").eq("id", mine[0].id).single()).data?.removed_at, 10000);
  await p.reload({ waitUntil: "networkidle" });
  await p.getByRole("list", { name: "Past notes" }).getByRole("button", { name: "Delete note: Love you" }).click();
  await waitFor(async () => !(await admin.from("notes").select("id").eq("id", mine[0].id).maybeSingle()).data, 10000);
  const { data: left } = await admin.storage.from("photos").list(`${owner.id}/doodles`);
  check("Delete removes the note and its drawing file", !(left ?? []).some((f) => mine[0].doodle_path.endsWith(f.name)), JSON.stringify(left?.map((f) => f.name)));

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
