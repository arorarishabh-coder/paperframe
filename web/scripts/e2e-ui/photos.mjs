// Photos screen: upload (incl. rejects), thumbnails, reorder, caption, pin → frame, preview, isolation, delete.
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
  const email = `e2e-photos-${tag}-${stamp}@paperframe.invalid`;
  const password = `Pf-${Math.random()}-X!`;
  await admin.from("allowed_emails").insert({ email, note: "e2e (temporary)" });
  emails.push(email);
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  users.push(data.user.id);
  const jar = new Map();
  const ssr = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { realtime, cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  await signInTestUser(admin, ssr, email);
  return { id: data.user.id, jar, ssr, cookies: [...jar].map(([name, value]) => ({ name, value, domain: "127.0.0.1", path: "/" })), header: [...jar].map(([n, v]) => `${n}=${v}`).join("; ") };
}

const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
let deviceId;
try {
  const owner = await user("owner");
  const other = await user("other");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `photos-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/photos", { waitUntil: "networkidle" });
  check("empty state shown", (await p.textContent("body")).includes("No photos yet"));

  // Upload: 3 real photos + a fake HEIC (unreadable) + a text file.
  const fx = WEB + "fixtures/";
  await p.setInputFiles("#photo-input", [
    ...["landscape.jpg", "portrait.jpg", "news.jpg"].map((n) => ({ name: n, mimeType: "image/jpeg", buffer: fs.readFileSync(fx + n) })),
    { name: "broken.heic", mimeType: "image/heic", buffer: Buffer.from("not really an image") },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") },
  ]);
  await p.getByText("Choose photos").waitFor({ timeout: 90000 });
  const body = await p.textContent("body");
  check("3 photos added", (body.match(/Added/g) ?? []).length === 3);
  check("unreadable HEIC rejected with guidance", body.includes("Most Compatible"));
  check("text file rejected before upload", body.includes("Not a supported image"));
  await p.reload({ waitUntil: "networkidle" });
  const thumbs = await p.locator("[class*=thumb]").evaluateAll((els) => els.filter((e) => e.tagName === "IMG").map((e) => e.naturalWidth));
  check("3 thumbnails load from private storage", thumbs.length === 3 && thumbs.every((w) => w > 0), thumbs.join(","));
  const { data: rows } = await admin.from("photos").select("id, original_path, width, height, position").eq("user_id", owner.id).order("position");
  check("DB: 3 rows, positions 0..2, dimensions stored", rows.length === 3 && rows.map((r) => r.position).join() === "0,1,2" && rows.every((r) => r.width > 0 && r.height > 0));
  const { data: leftovers } = await admin.storage.from("photos").list(owner.id);
  check("rejected HEIC removed from storage", (leftovers ?? []).length === 3, `${leftovers?.length} folders`);

  // Reorder: move the 2nd photo earlier.
  const secondId = rows[1].id;
  await p.locator("li").nth(1).getByRole("button", { name: /Move photo \d+ earlier/ }).click();
  // Wait until the grid itself shows the new order (the first thumbnail is now that photo).
  await p.waitForFunction((id) => document.querySelector("li img")?.getAttribute("src")?.includes(id), secondId, { timeout: 15000 });
  let re = [];
  for (let t = 0; t < 20 && re[0]?.id !== secondId; t++) {
    await p.waitForTimeout(500);
    re = (await admin.from("photos").select("id").eq("user_id", owner.id).order("position")).data;
  }
  check("reorder: shown instantly and saved (second photo is now first)", re[0].id === secondId);
  await p.reload({ waitUntil: "networkidle" });
  check("reorder survives a reload", (await p.locator("li img").first().getAttribute("src")).includes(secondId));

  // Caption + lock.
  await p.locator("li").first().getByRole("button", { name: /Edit caption of photo/ }).click();
  await p.getByRole("textbox", { name: "Caption" }).fill("Some places ask nothing of you but to stand still.");
  await p.getByLabel(/Keep this caption/).check();
  await p.getByRole("button", { name: "Save caption" }).click();
  await p.getByText("“Some places ask nothing of you but to stand still.”").waitFor({ timeout: 10000 });
  const { data: cap } = await admin.from("photos").select("caption, caption_locked").eq("id", secondId).single();
  const { data: allCaps } = await admin.from("photos").select("id, caption, caption_locked, position").eq("user_id", owner.id).order("position");
  check("caption saved and locked", cap.caption === "Some places ask nothing of you but to stand still." && cap.caption_locked === true, JSON.stringify({ cap, secondId, allCaps }));

  // Pin → frame sync shows it.
  await p.locator("li").first().getByRole("button", { name: /^Pin photo/ }).click();
  await p.getByText("Pinned", { exact: true }).waitFor({ timeout: 10000 });
  const m = await (await fetch(BASE + "/api/device/sync", { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  check("pin reaches the frame (sync config.pinned)", m.config.pinned?.item_id === secondId);

  // Frame preview of this photo.
  await p.locator("li").first().getByRole("button", { name: /Preview photo \d+ on the frame/ }).click();
  const img = p.getByAltText("This photo as the frame shows it");
  await img.waitFor();
  await p.waitForFunction(() => document.querySelector('img[alt="This photo as the frame shows it"]')?.complete);
  check("frame preview renders at 800×480", (await img.evaluate((e) => `${e.naturalWidth}x${e.naturalHeight}`)) === "800x480");
  await p.screenshot({ path: SHOTS + "photos-preview.png" });
  await p.getByRole("button", { name: "Close" }).click();
  await p.screenshot({ path: SHOTS + "photos-grid.png", fullPage: true });

  // Isolation: the other account.
  const r1 = await fetch(`${BASE}/api/photos/${secondId}/preview`, { headers: { Cookie: other.header } });
  check("another account can't preview my photo", r1.status === 404);
  const { data: su, error: se } = await other.ssr.storage.from("photos").createSignedUrl(`${owner.id}/${secondId}/thumb.webp`, 60);
  check("another account can't sign a URL for my photo", !su?.signedUrl && !!se);
  const { data: rm } = await other.ssr.storage.from("photos").remove([`${owner.id}/${secondId}/thumb.webp`]);
  check("another account can't delete my stored photo", (rm ?? []).length === 0);
  const { data: seen } = await other.ssr.from("photos").select("id");
  check("another account sees none of my photos", (seen ?? []).length === 0);

  // Delete (the pinned one): row, files and pin all go.
  p.once("dialog", (d) => d.accept());
  await p.locator("li").first().getByRole("button", { name: /Delete photo/ }).click();
  await p.waitForTimeout(1500);
  const { data: after } = await admin.from("photos").select("id").eq("user_id", owner.id);
  check("delete removes the row", after.length === 2 && !after.some((x) => x.id === secondId));
  const { data: files } = await admin.storage.from("photos").list(`${owner.id}/${secondId}`);
  check("delete removes original + thumbnail", (files ?? []).length === 0);
  const { data: st } = await admin.from("settings").select("pinned_photo_id").eq("user_id", owner.id).single();
  check("deleting the pinned photo clears the pin", st.pinned_photo_id === null);

  // Phone layout.
  const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await mctx.addCookies(owner.cookies);
  const mp = await mctx.newPage();
  await mp.goto(BASE + "/app/photos", { waitUntil: "networkidle" });
  await mp.screenshot({ path: SHOTS + "photos-mobile.png", fullPage: true });
  check("mobile: no horizontal overflow", (await mp.evaluate(() => document.documentElement.scrollWidth - innerWidth)) === 0);
  await mctx.close();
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
  await admin.from("rate_events").delete().or(`key.like.register:%,${users.map((u) => `key.eq.claim:${u}`).join(",")}`);
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test accounts, their photos and frame`);
}
process.exitCode = fail ? 1 : 0;
