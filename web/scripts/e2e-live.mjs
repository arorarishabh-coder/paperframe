// Live-data end to end: a temporary account with a city, holdings and a photo, a connected frame,
// every job run for real (Open-Meteo, Finnhub/Yahoo, RSS, Claude) but SCOPED to the test user
// (?user=), then the frame's pages fetched through the device API and saved to out/live-*.png.
// Real symbols are needed for real prices; they're removed afterwards unless someone holds them.
// News is shared real data and is left in place.
// Usage: E2E_BASE=http://127.0.0.1:3002 node scripts/e2e-live.mjs   (spends a few cents of Claude usage)
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";
import { signInTestUser } from "./lib/test-session.mjs";

const BASE = process.env.E2E_BASE || "http://127.0.0.1:3002";
const env = Object.fromEntries(fs.readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const U = env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(U, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const OUT = path.join(process.cwd(), "out");
fs.mkdirSync(OUT, { recursive: true });

let pass = 0;
let fail = 0;
const check = (n, ok, d = "") => {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${n}${d ? `  (${d})` : ""}`);
};
const tick = async (force, user) => {
  const qs = new URLSearchParams({ ...(force ? { force } : {}), ...(user ? { user } : {}) });
  const res = await fetch(`${BASE}/api/jobs/tick?${qs}`, { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } });
  return { status: res.status, body: await res.json() };
};

const email = `e2e-live-${Date.now()}@paperframe.invalid`;
const LAT = 32.9 + Math.floor(Math.random() * 90) / 1000; // unique ~1 km cell near Coppell, not a real user's
const LON = -97.1 + Math.floor(Math.random() * 90) / 1000;
const LOC_KEY = `${LAT.toFixed(2)},${LON.toFixed(2)},imperial`;
const TICKERS = ["AAPL", "VOO", "MSFT"];
const password = `Pf-${Math.random()}-X!`;
let uid;
let deviceId;
try {
  check("tick refuses a missing/wrong secret", (await fetch(`${BASE}/api/jobs/tick`, { method: "POST", headers: { Authorization: "Bearer nope" } })).status === 401);

  await admin.from("allowed_emails").insert({ email, note: "e2e live (temporary)" });
  const { data: cu } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: "Live Tester" } });
  uid = cu.user.id;
  const jar = new Map();
  const ssr = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  await signInTestUser(admin, ssr, email);
  const cookie = [...jar].map(([n, v]) => `${n}=${v}`).join("; ");

  // The user's data, written the way the app does (as the user, through RLS).
  await ssr.from("settings").insert({ user_id: uid, city: "Coppell, Texas, United States", lat: LAT, lon: LON, timezone: "America/Chicago", units: "imperial", quote_style: "mixed", ai_tone: "warm" });
  const lotsIns = await ssr.from("portfolio_lots").insert([
    { user_id: uid, ticker: "AAPL", shares: 12, hidden: false },
    { user_id: uid, ticker: "VOO", shares: 8, hidden: false },
    { user_id: uid, ticker: "MSFT", shares: 5, hidden: true }, // hidden from the frame, still counted in the total
  ]);
  check("holdings saved", !lotsIns.error, lotsIns.error?.message);
  const photoId = crypto.randomUUID();
  const orig = `${uid}/${photoId}/original.jpg`;
  await ssr.storage.from("photos").upload(orig, fs.readFileSync("fixtures/landscape.jpg"), { contentType: "image/jpeg" });
  await ssr.from("photos").insert({ id: photoId, user_id: uid, original_path: orig, position: 0 });

  // A frame, claimed by this account.
  const reg = await (await fetch(`${BASE}/api/device/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `live-${Date.now()}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  const claim = await fetch(`${BASE}/api/device/claim`, { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify({ code: reg.claim_code }) });
  check("frame claimed", claim.status === 200);

  // Every job, for real.
  const t0 = Date.now();
  const { status, body } = await tick("weather,quotes,news,captions,render", uid);
  console.log(`tick: HTTP ${status} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  for (const r of body.results ?? []) console.log(`   ${r.job.padEnd(8)} ${r.ok ? "ok " : "ERR"} ${JSON.stringify(r.detail ?? r.error).slice(0, 220)}`);
  check("all jobs ran without failing", status === 200 && (body.results ?? []).length === 5 && body.results.every((r) => r.ok));

  // Data landed.
  const { data: snap } = await admin.from("weather_snapshots").select("data").eq("loc_key", LOC_KEY).maybeSingle();
  const wx = body.results.find((r) => r.job === "weather")?.detail;
  check("fresh weather fetched for the test location, with AI outlook", wx?.refreshed === 1 && !!snap?.data?.text?.outlook, snap?.data?.text?.outlook);
  const { data: qs } = await admin.from("quotes").select("ticker, last, prev_close, name").in("ticker", ["AAPL", "VOO", "MSFT", "^GSPC", "^TNX", "BTC-USD"]);
  check("quotes for holdings + indices", (qs ?? []).length === 6, (qs ?? []).map((x) => `${x.ticker}=${x.last}`).join(" "));
  const { count: newsCount } = await admin.from("news_items").select("*", { count: "exact", head: true });
  const { count: digested } = await admin.from("news_items").select("*", { count: "exact", head: true }).not("extract", "is", null);
  check("news ingested (≤30 per category × 5) with AI extracts", (newsCount ?? 0) > 0 && (newsCount ?? 0) <= 150 && (digested ?? 0) >= 3, `${newsCount} stories, ${digested} with extracts`);
  const { data: ph } = await admin.from("photos").select("caption, caption_id, subject, panel_path").eq("id", photoId).single();
  check("photo's panel bitmap stored once (QA-63)", /\/panel-(bw|g4)\.png$/.test(ph.panel_path ?? "") && ph.panel_path.startsWith(`${uid}/${photoId}/`));
  check("photo captioned by AI (fits, ≤90 chars)", !!ph.caption && ph.caption.length <= 90, `${ph.subject}: “${ph.caption}”`);
  const { data: hist } = await admin.from("caption_history").select("caption_id").eq("user_id", uid);
  check("caption recorded in never-reuse history", (hist ?? []).some((h) => h.caption_id === ph.caption_id));

  // What the frame gets.
  const m = await (await fetch(`${BASE}/api/device/sync`, { headers: { Authorization: `Bearer ${reg.device_token}` } })).json();
  const types = (m.pages ?? []).map((p) => `${p.type}×${p.items.length}`).join(", ");
  check("frame gets all 5 live pages", ["home", "weather", "photos", "portfolio", "news"].every((t) => m.pages.some((p) => p.type === t)), types);
  for (const p of m.pages ?? []) {
    for (const it of p.items.slice(0, 2)) {
      const img = await fetch(`${BASE}${it.image_url}`, { headers: { Authorization: `Bearer ${reg.device_token}` } });
      const buf = Buffer.from(await img.arrayBuffer());
      fs.writeFileSync(path.join(OUT, `live-${p.type}-${it.id.slice(0, 8)}.png`), buf);
      check(`bitmap ${p.type}/${it.id.slice(0, 8)} downloads`, img.status === 200 && buf.length > 1000, `${buf.length} B`);
    }
  }

  // Syncs never render (QA-63): a sync leaves every bitmap's timestamp as it was.
  const beforeSync = (await admin.from("rendered_pages").select("item_id, rendered_at").eq("user_id", uid)).data ?? [];
  await fetch(`${BASE}/api/device/sync`, { headers: { Authorization: `Bearer ${reg.device_token}` } });
  const afterSync = (await admin.from("rendered_pages").select("item_id, rendered_at").eq("user_id", uid)).data ?? [];
  check("a device sync renders nothing", beforeSync.length === afterSync.length && beforeSync.every((b) => afterSync.find((a) => a.item_id === b.item_id)?.rendered_at === b.rendered_at));

  // Idempotence: a second render with unchanged data redraws nothing.
  const before = (await admin.from("rendered_pages").select("item_id, etag, rendered_at").eq("user_id", uid)).data ?? [];
  await tick("render", uid);
  const after = (await admin.from("rendered_pages").select("item_id, etag, rendered_at").eq("user_id", uid)).data ?? [];
  check("unchanged data → nothing re-rendered", before.length === after.length && before.every((b) => after.find((a) => a.item_id === b.item_id)?.rendered_at === b.rendered_at), before.filter((b) => after.find((a) => a.item_id === b.item_id)?.rendered_at !== b.rendered_at).map((b) => b.item_id).join(","));

  // A change re-renders only what it touches.
  await ssr.from("photos").update({ caption: "Some places ask nothing of you but to stand still.", caption_locked: true }).eq("id", photoId);
  await tick("render", uid);
  const after2 = (await admin.from("rendered_pages").select("page, item_id, rendered_at").eq("user_id", uid)).data ?? [];
  const changed = after2.filter((a) => a.rendered_at !== after.find((b) => b.item_id === a.item_id)?.rendered_at).map((a) => a.page);
  check("editing a caption re-renders only that photo", changed.length === 1 && changed[0] === "photos", changed.join(","));
} catch (e) {
  fail++;
  console.log("ERROR", e);
} finally {
  if (deviceId) await admin.from("devices").delete().eq("id", deviceId);
  if (uid) {
    for (const bucket of ["photos", "renders"]) {
      const { data: dirs } = await admin.storage.from(bucket).list(uid);
      for (const d of dirs ?? []) {
        const { data: files } = await admin.storage.from(bucket).list(`${uid}/${d.name}`);
        if (files?.length) await admin.storage.from(bucket).remove(files.map((f) => `${uid}/${d.name}/${f.name}`));
      }
    }
    await admin.auth.admin.deleteUser(uid).catch(() => {});
  }
  await admin.from("allowed_emails").delete().eq("email", email);
  // QA-64: remove what this test put into shared tables, unless a real user holds/uses it.
  await admin.from("weather_snapshots").delete().eq("loc_key", LOC_KEY);
  const { data: stillHeld } = await admin.from("portfolio_lots").select("ticker").in("ticker", TICKERS);
  const drop = TICKERS.filter((t) => !(stillHeld ?? []).some((l) => l.ticker === t));
  if (drop.length) {
    await admin.from("quotes").delete().in("ticker", drop);
    await admin.from("quote_history").delete().in("ticker", drop);
  }
  await admin.from("rate_events").delete().or(`key.like.register:%${uid ? `,key.eq.claim:${uid}` : ""}`);
  console.log(`\n${pass} passed, ${fail} failed · test account, photo, frame, snapshot and test tickers removed (shared news kept)`);
  process.exitCode = fail ? 1 : 0;
}
