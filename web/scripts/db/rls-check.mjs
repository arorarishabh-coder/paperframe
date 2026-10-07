// Live security check: impersonates two users + an anonymous visitor and tries allowed/forbidden
// actions against the real database, inside a transaction that is always rolled back.
// Usage: npm run db:rls-check   (exit code 1 on any failure)
import { dbUrl } from "./env.mjs";
import pg from "pg";
import fs from "node:fs";
import path from "node:path";
const c = new pg.Client({ connectionString: dbUrl(), ssl: { rejectUnauthorized: false } });
await c.connect();
const A = "00000000-0000-4000-a000-00000000000a", B = "00000000-0000-4000-a000-00000000000b";
const C = "00000000-0000-4000-a000-00000000000c"; // signed in but NOT invited
const emailOf = (id) => `${id.slice(-1)}@test.invalid`;
let pass = 0, fail = 0;
const as = async (who) => {
  await c.query("reset role");
  if (who === "admin") return;
  if (who === "anon") { await c.query("set local role anon"); await c.query(`select set_config('request.jwt.claims','{"role":"anon"}',true)`); return; }
  await c.query("set local role authenticated");
  await c.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ sub: who, role: "authenticated", email: emailOf(who) })]);
};
async function check(name, who, sql, expect, params = []) {
  await c.query("savepoint s");
  let got;
  try { await as(who); const r = await c.query(sql, params); got = r.command === "SELECT" ? `rows:${r.rowCount}` : `ok:${r.rowCount}`; }
  catch (e) { got = `error:${e.code}`; }
  await c.query("rollback to savepoint s");
  const ok = typeof expect === "function" ? expect(got) : got === expect;
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name.padEnd(62)} ${got}${ok ? "" : `  (expected ${expect})`}`);
}
const denied = (g) => g.startsWith("error:42501") || g === "ok:0" || g === "rows:0";
await c.query("begin");
// fixtures as admin (rolled back at the end)
for (const id of [A, B, C]) await c.query("insert into auth.users (id, email, aud, role, instance_id) values ($1, $2, 'authenticated', 'authenticated', '00000000-0000-0000-0000-000000000000')", [id, emailOf(id)]);
await c.query("insert into allowed_emails (email) values ($1), ($2)", [emailOf(A), emailOf(B)]); // C stays uninvited
await c.query("insert into settings (user_id, city) values ($1,'A-town')", [A]);
await c.query("insert into devices (hw_id, user_id, token_hash, claim_code) values ('hw-a', $1, 'secret-hash', '123456')", [A]);
await c.query("insert into quotes (ticker, last) values ('ZZ-RLS', 227.5)"); // fake ticker: real quotes exist
await c.query("insert into rendered_pages (user_id, page, item_id, image_path, etag) values ($1,'home','home','x','e')", [A]);
const PA = "00000000-0000-4000-b000-0000000000a1", PB = "00000000-0000-4000-b000-0000000000b1";
await c.query("insert into photos (id, user_id, original_path) values ($1,$2,$3), ($4,$5,$6)", [PA, A, `${A}/p/original.jpg`, PB, B, `${B}/p/original.jpg`]);
await c.query("insert into portfolio_lots (user_id, ticker, shares) values ($1,'ZZ-RLS',10)", [A]);
await c.query("insert into news_prefs (user_id, source) values ($1,'bbc')", [A]);
await c.query("insert into caption_history (user_id, caption_id, caption) values ($1,'seed','x')", [A]);
await c.query("insert into rate_events (key) values ('register:test')");

console.log("-- settings");
await check("A reads own settings", A, "select * from settings", "rows:1");
await check("B cannot read A's settings", B, "select * from settings", "rows:0");
await check("B cannot insert settings as A", B, "insert into settings (user_id) values ($1)", (g) => g.startsWith("error:42501"), [A]);
await check("B can insert own settings", B, "insert into settings (user_id) values ($1)", "ok:1", [B]);
await check("page_order rejects unknown pages", B, "insert into settings (user_id, page_order) values ($1, array['home','bogus'])", "error:23514", [B]);
await check("default page_order includes home", "admin", "select 1 from settings where 'home' = any(page_order) and user_id=$1", "rows:1", [A]);
console.log("-- devices (server-managed)");
await check("A sees own device (safe columns)", A, "select id, name, last_sync_at from devices", "rows:1");
await check("A cannot read token_hash", A, "select token_hash from devices", "error:42501");
await check("A cannot read claim_code", A, "select claim_code from devices", "error:42501");
await check("B cannot see A's device", B, "select id from devices", "rows:0");
await check("A can rename own device (by id, as the app does)", A, "update devices set name='Kitchen' where id=(select id from devices limit 1)", "ok:1");
await check("A cannot filter devices by hidden hw_id", A, "update devices set name='x' where hw_id='hw-a'", "error:42501");
await check("A cannot change token_hash", A, "update devices set token_hash='x'", "error:42501");
await check("A cannot reassign user_id (claim) directly", A, "update devices set user_id=$1", "error:42501", [B]);
await check("A cannot insert a device", A, "insert into devices (hw_id, token_hash) values ('hw-z','h')", "error:42501");
await check("A cannot delete a device", A, "delete from devices", "error:42501");
await check("B cannot rename A's device", B, "update devices set name='pwned'", denied);
console.log("-- caption history (append-only)");
await check("A appends own caption", A, "insert into caption_history (user_id, caption_id, caption) values ($1,'c1','hi')", "ok:1", [A]);
await check("A cannot append for B", A, "insert into caption_history (user_id, caption_id, caption) values ($1,'c1','hi')", (g) => g.startsWith("error:42501"), [B]);
await check("A cannot delete history", A, "delete from caption_history", "error:42501");
await check("A cannot update history", A, "update caption_history set caption='x'", "error:42501");
console.log("-- rendered pages / shared data");
await check("A reads own rendered pages", A, "select * from rendered_pages", "rows:1");
await check("A cannot write rendered pages", A, "insert into rendered_pages (user_id, page, item_id, image_path, etag) values ($1,'news','n','x','e')", (g) => g.startsWith("error:42501"), [A]);
await check("signed-in user reads quotes", A, "select * from quotes where ticker = 'ZZ-RLS'", "rows:1");
await check("signed-in user cannot write quotes", A, "insert into quotes (ticker) values ('X')", (g) => g.startsWith("error:42501"));
await check("signed-in user cannot read ai_cache", A, "select * from ai_cache", "rows:0");
console.log("-- photos, holdings, news prefs (owner-only)");
await check("A sees only own photos", A, "select id from photos", "rows:1");
await check("B cannot read A's photo", B, "select id from photos where id=$1", "rows:0", [PA]);
await check("B cannot insert a photo as A", B, "insert into photos (user_id, original_path) values ($1,$2)", (g) => g.startsWith("error:42501"), [A, `${A}/x.jpg`]);
await check("photo path must be in the owner's folder", A, "insert into photos (user_id, original_path) values ($1,$2)", "error:23514", [A, `${B}/stolen.jpg`]);
await check("owner can't repoint a photo at another user's file", A, "update photos set original_path=$1 where id=$2", "error:23514", [`${B}/p/original.jpg`, PA]);
await check("A can pin own photo", A, "insert into settings (user_id, pinned_photo_id) values ($1,$2) on conflict (user_id) do update set pinned_photo_id=excluded.pinned_photo_id", "ok:1", [A, PA]);
await check("A cannot pin B's photo", A, "update settings set pinned_photo_id=$1 where user_id=$2", "error:23503", [PB, A]);
await check("caption history can't reference B's photo", A, "insert into caption_history (user_id, caption_id, photo_id, caption) values ($1,'c9',$2,'x')", "error:23503", [A, PB]);
await check("B cannot read A's holdings", B, "select * from portfolio_lots", "rows:0");
await check("B cannot change A's holdings", B, "update portfolio_lots set shares=1", "ok:0");
console.log("-- Schwab-synced holdings (0031): only hide/show from the app");
const SL = (await c.query("insert into portfolio_lots (user_id, ticker, shares, account_label, connection_provider) values ($1,'ZZ-SCH',5,'Schwab ··123','schwab') returning id", [A])).rows[0].id;
await check("A can hide a synced holding", A, "update portfolio_lots set hidden=true where id=$1", "ok:1", [SL]);
await check("A cannot change a synced holding's shares", A, "update portfolio_lots set shares=99 where id=$1", (g) => g.startsWith("error:P0001"), [SL]);
await check("A cannot delete a synced holding", A, "delete from portfolio_lots where id=$1", "ok:0", [SL]);
await check("A cannot add a synced holding", A, "insert into portfolio_lots (user_id, ticker, shares, connection_provider) values ($1,'X',1,'schwab')", (g) => g.startsWith("error:42501"), [A]);
await check("A cannot turn a manual holding into a synced one", A, "update portfolio_lots set connection_provider='schwab' where ticker='ZZ-RLS'", (g) => g.startsWith("error:P0001"));
await check("A can still edit a manual holding", A, "update portfolio_lots set shares=11 where ticker='ZZ-RLS'", "ok:1");
await check("B cannot hide A's synced holding", B, "update portfolio_lots set hidden=false where id=$1", "ok:0", [SL]);
await check("user cannot plant a Schwab connection", A, "insert into oauth_links (user_id, provider, account_email, refresh_token_enc) values ($1, 'schwab', 'x', 'v1.a.b.c')", "error:42501", [A]);
await check("B cannot read A's news prefs", B, "select * from news_prefs", "rows:0");
await check("B cannot read A's caption history", B, "select * from caption_history", "rows:0");
await check("B cannot read A's rendered pages", B, "select * from rendered_pages", "rows:0");
console.log("-- notes (7.2)");
await c.query("insert into notes (user_id, body, author) values ($1,'A note','Mom')", [A]);
await check("A reads own notes", A, "select * from notes", "rows:1");
await check("B cannot read A's notes", B, "select * from notes", "rows:0");
await check("B cannot post a note as A", B, "insert into notes (user_id, body) values ($1,'hi')", (g) => g.startsWith("error:42501"), [A]);
await check("B cannot delete A's notes", B, "delete from notes", "ok:0");
await check("A posts own note", A, "insert into notes (user_id, body) values ($1,'mine')", "ok:1", [A]);
await check("note length is capped at 140", A, "insert into notes (user_id, body) values ($1, repeat('x',141))", "error:23514", [A]);
await check("uninvited cannot post notes", C, "insert into notes (user_id, body) values ($1,'x')", (g) => g.startsWith("error:42501"), [C]);
await check("anon cannot read notes", "anon", "select * from notes", denied);
// 0021: drawings + history
await check("a note needs text or a drawing", A, "insert into notes (user_id, body) values ($1, '')", "error:23514", [A]);
await check("a drawing note may have no text", A, "insert into notes (id, user_id, body, doodle_path) values ('00000000-0000-4000-8000-0000000000d1', $1, '', $2)", "ok:1", [A, `${A}/doodles/00000000-0000-4000-8000-0000000000d1.png`]);
await check("a note can't point at another user's file", A, "insert into notes (user_id, body, doodle_path) values ($1, '', $2)", "error:23514", [A, `${B}/doodles/x.png`]);
await check("...nor be re-pointed later", A, "update notes set doodle_path = $1 where body = 'A note'", "error:23514", [`${B}/doodles/00000000-0000-4000-8000-0000000000d1.png`]);
await check("A takes down + saves own note", A, "update notes set removed_at = now(), saved = true where user_id = $1", (g) => g.startsWith("ok:"), [A]);
await check("B cannot save or restore A's notes", B, "update notes set saved = false, removed_at = null", "ok:0");
await c.query("insert into family_members (user_id, name, token_hash, token_enc) values ($1,'Mom','h-a','v1.a.b.c')", [A]);
await check("user cannot read family links (hashes or encrypted tokens)", A, "select * from family_members", "error:42501");
await check("anon cannot read family links", "anon", "select * from family_members", "error:42501");
await check("user cannot mint a family link", A, "insert into family_members (user_id, name, token_hash) values ($1,'X','x')", "error:42501", [A]);
await check("a link that's off has no hash (and the other way round)", "admin", "insert into family_members (user_id, name, token_hash, revoked_at) values ($1,'Y','h-y', now())", "error:23514", [A]);
await check("settings accept the notes page", A, "update settings set page_order = array['home','weather','photos','portfolio','news','notes'] where user_id=$1", "ok:1", [A]);
await check("push_page accepts notes", "admin", "update devices set push_page='notes' where hw_id='hw-a'", "ok:1");
console.log("-- places + commute (7.4)");
await c.query("insert into places (user_id, kind, label, address) values ($1,'home','Home','1 Main St'), ($1,'place','Office','2 Main St')", [A]);
await check("A reads own places", A, "select * from places", "rows:2");
await check("B cannot read A's places (home address)", B, "select * from places", "rows:0");
await check("B cannot add a place for A", B, "insert into places (user_id, kind, label, address) values ($1,'place','X','3 Main St')", (g) => g.startsWith("error:42501"), [A]);
await check("one home per user", A, "insert into places (user_id, kind, label, address) values ($1,'home','Home 2','9 Main St')", "error:23505", [A]);
await check("anon cannot read places", "anon", "select * from places", denied);
await c.query("insert into commute_times (place_id, user_id, minutes) select id, user_id, 20 from places where user_id=$1 and kind='place'", [A]);
await check("A reads own drive times", A, "select * from commute_times", "rows:1");
await check("B cannot read A's drive times", B, "select * from commute_times", "rows:0");
await check("user cannot write drive times", A, "update commute_times set minutes=1", (g) => g.startsWith("error:42501") || g === "ok:0");
await check("user cannot read the API usage counter", A, "select * from api_usage", "error:42501");
await check("user cannot spend the API budget", A, "select public.use_api('routes-pro', 4800)", "error:42501");
await check("cap refuses calls once reached", "admin", "select public.use_api('rls-test', 0) as ok", (g) => g === "rows:1");
await check("settings accept the morning page", A, "update settings set page_order = array['morning','home','weather','photos','portfolio','news','notes','commute'] where user_id=$1", "ok:1", [A]);
console.log("-- Apple (iPhone shortcut)");
await c.query("insert into sleep_nights (user_id, night, asleep_min) values ($1, '2026-10-01', 420)", [A]);
await c.query("insert into reminder_lists (user_id, list_name, items) values ($1, 'Groceries', '[]')", [A]);
await check("A reads own sleep", A, "select * from sleep_nights", "rows:1");
await check("B cannot read A's sleep", B, "select * from sleep_nights", "rows:0");
await check("user cannot write sleep (server only)", A, "insert into sleep_nights (user_id, night, asleep_min) values ($1, '2026-10-02', 1)", (g) => g.startsWith("error:42501"), [A]);
await check("B cannot read A's reminders", B, "select * from reminder_lists", "rows:0");
await check("user cannot read shortcut key hashes", A, "select * from apple_links", "error:42501");
await check("anon cannot read sleep", "anon", "select * from sleep_nights", denied);
await check("settings accept the commute page", A, "update settings set page_order = array['home','weather','photos','portfolio','news','notes','commute'] where user_id=$1", "ok:1", [A]);
console.log("-- note replies (0029)");
const { rows: [an] } = await c.query("select id from notes where user_id = $1 limit 1", [A]);
await check("A replies to own note", A, "insert into note_replies (note_id, user_id, body) values ($1, $2, 'Thanks!')", "ok:1", [an.id, A]);
await check("B can't reply to A's note", B, "insert into note_replies (note_id, user_id, body) values ($1, $2, 'x')", (g) => g.startsWith("error:42501"), [an.id, B]);
await c.query("insert into note_replies (note_id, user_id, body) values ($1, $2, 'seen')", [an.id, A]);
await check("B can't read A's replies", B, "select * from note_replies", "rows:0");
await check("anon can't read replies", "anon", "select * from note_replies", denied);
await check("uninvited can't reply", C, "insert into note_replies (note_id, user_id, body) values ($1, $2, 'x')", (g) => g.startsWith("error:42501"), [an.id, C]);
await check("replies are capped at 140", A, "insert into note_replies (note_id, user_id, body) values ($1, $2, repeat('x',141))", "error:23514", [an.id, A]);
console.log("-- calendars + connected accounts (0020, 0023, 0024)");
const { rows: [feed] } = await c.query("insert into calendar_feeds (user_id, label, kind, remote_id) values ($1, 'Family', 'google', 'family@group.calendar.google.com') returning id", [A]);
await c.query("insert into calendar_events (feed_id, user_id, title, start_at) values ($1, $2, 'Dentist', now())", [feed.id, A]);
await c.query("insert into oauth_links (user_id, provider, account_email, refresh_token_enc, mail_enabled) values ($1, 'microsoft', 'a@contoso.example', 'v1.x.y.z', true)", [A]);
await c.query("insert into mail_tasks (user_id, tasks, mail_count) values ($1, '[{\"task\":\"Reply to Sam\",\"from\":\"Sam\",\"due\":null}]', 3)", [A]);
await check("user cannot read connection tokens (server only)", A, "select * from oauth_links", "error:42501");
await check("user cannot plant a connection", A, "insert into oauth_links (user_id, provider, account_email, refresh_token_enc) values ($1, 'google', 'x@y.z', 'v1.a.b.c')", "error:42501", [A]);
await check("anon cannot read connection tokens", "anon", "select * from oauth_links", "error:42501");
await check("user cannot read calendar feeds (server only)", A, "select * from calendar_feeds", "error:42501");
await check("user cannot add a calendar feed directly", A, "insert into calendar_feeds (user_id, label, kind, remote_id) values ($1, 'x', 'google', 'x')", "error:42501", [A]);
await check("pasted iCal links are gone (only google/microsoft)", "admin", "insert into calendar_feeds (user_id, label, kind, remote_id) values ($1, 'x', 'ics', 'x')", "error:23514", [A]);
await check("A reads own events", A, "select * from calendar_events", "rows:1");
await check("B cannot read A's events", B, "select * from calendar_events", "rows:0");
await check("user cannot write events (server only)", A, "insert into calendar_events (feed_id, user_id, title, start_at) values ($1, $2, 'x', now())", "error:42501", [feed.id, A]);
await check("user cannot delete events", A, "delete from calendar_events", (g) => g.startsWith("error:42501") || g === "ok:0");
await check("anon cannot read events", "anon", "select * from calendar_events", denied);
await check("A reads own email tasks", A, "select * from mail_tasks", "rows:1");
await check("B cannot read A's email tasks", B, "select * from mail_tasks", "rows:0");
await check("user cannot write email tasks (server only)", A, "update mail_tasks set tasks = '[]'", (g) => g.startsWith("error:42501") || g === "ok:0");
await check("uninvited cannot read email tasks", C, "select * from mail_tasks", "rows:0");
await check("anon cannot read email tasks", "anon", "select * from mail_tasks", denied);
await check("settings accept the agenda + My Day pages", A, "update settings set page_order = array['morning','agenda','day','home'] where user_id=$1", "ok:1", [A]);
console.log("-- frame Wi-Fi (0025, 0026)");
const { rows: [dev] } = await c.query("select id from devices where user_id = $1 limit 1", [A]);
await c.query("update devices set net = '{\"state\":\"online\",\"ssid\":\"Home\"}', time_ok = true where id = $1", [dev.id]);
await c.query("insert into wifi_requests (user_id, device_id, ssid, psk_enc) values ($1, $2, 'Lake House', 'v1.a.b.c')", [A, dev.id]);
await check("owner reads the frame's Wi-Fi report", A, "select net, time_ok from devices where id = $1", "rows:1", [dev.id]);
await check("B cannot read A's frame report", B, "select net from devices", "rows:0");
await check("user cannot read Wi-Fi requests (passwords, server only)", A, "select * from wifi_requests", "error:42501");
await check("user cannot queue a network directly", A, "insert into wifi_requests (user_id, device_id, ssid, psk_enc) values ($1, $2, 'x', 'v1.a.b.c')", "error:42501", [A, dev.id]);
await check("anon cannot read Wi-Fi requests", "anon", "select * from wifi_requests", "error:42501");
await check("a finished request can't keep its password", "admin", "update wifi_requests set status = 'saved' where ssid = 'Lake House'", "error:23514");
await check("user cannot write the frame's report", A, "update devices set net = null where id = $1", (g) => g.startsWith("error:42501") || g === "ok:0", [dev.id]);
await check("world clock: at most 6 places", A, "update settings set world_clocks = (select jsonb_agg(jsonb_build_object('label','x','tz','UTC')) from generate_series(1,7)) where user_id = $1", "error:23514", [A]);
await check("settings accept the world page", A, "update settings set page_order = array['home','world'] where user_id=$1", "ok:1", [A]);
console.log("-- internal tables and TRUNCATE");
await check("user cannot read rate_events", A, "select * from rate_events", "error:42501");
await check("user cannot read _migrations", A, "select * from _migrations", "error:42501");
await check("anon cannot read rate_events", "anon", "select * from rate_events", "error:42501");
await check("user cannot read job_runs", A, "select * from job_runs", "error:42501");
await check("user cannot write job_runs", A, "insert into job_runs (job) values ('x')", "error:42501");
await check("anon cannot read job_runs", "anon", "select * from job_runs", "error:42501");
await check("user cannot read events_cache", A, "select * from events_cache", "error:42501");
await check("anon cannot read events_cache", "anon", "select * from events_cache", "error:42501");
await check("user cannot write events_cache", A, "insert into events_cache (key, data) values (repeat('a', 64), '[]')", "error:42501");
await check("user cannot read weather snapshots (others' locations)", A, "select * from weather_snapshots", "error:42501");
await check("user cannot TRUNCATE (bypasses RLS)", A, "truncate settings", "error:42501");
await check("anon cannot TRUNCATE", "anon", "truncate photos", "error:42501");
await check("user cannot read the invite list", A, "select * from allowed_emails", "error:42501");
await check("user cannot add themselves to the invite list", A, "insert into allowed_emails (email) values ('me@x.com')", "error:42501");
await check("anon cannot read the invite list", "anon", "select * from allowed_emails", "error:42501");
console.log("-- signed in but NOT invited (direct Supabase access, bypassing the app)");
await check("uninvited cannot create own settings", C, "insert into settings (user_id) values ($1)", (g) => g.startsWith("error:42501"), [C]);
await check("uninvited cannot add photos rows", C, "insert into photos (user_id, original_path) values ($1,$2)", (g) => g.startsWith("error:42501"), [C, `${C}/p/o.jpg`]);
await check("uninvited cannot add holdings", C, "insert into portfolio_lots (user_id, ticker, shares) values ($1,'X',1)", (g) => g.startsWith("error:42501"), [C]);
await check("uninvited cannot read shared quotes", C, "select * from quotes", "rows:0");
await check("uninvited cannot read shared news", C, "select * from news_items", "rows:0");
await check("uninvited cannot upload to own storage folder", C, "insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)", (g) => g.startsWith("error:42501"), [`${C}/p/original.jpg`, C]);
await check("invited user still reads quotes", A, "select * from quotes where ticker = 'ZZ-RLS'", "rows:1");
await check("sign-up hook rejects an uninvited email", "admin", "select 1 where public.hook_before_user_created($1::jsonb) ? 'error'", "rows:1", [JSON.stringify({ user: { email: "Stranger@Example.com" } })]);
await check("sign-up hook allows an invited email (any case)", "admin", "select 1 where public.hook_before_user_created($1::jsonb) = '{}'::jsonb", "rows:1", [JSON.stringify({ user: { email: emailOf(A).toUpperCase() } })]);
await check("clients cannot call the sign-up hook", "anon", "select public.hook_before_user_created('{}'::jsonb)", "error:42501");
console.log("-- anonymous visitor");
await check("anon cannot read settings", "anon", "select * from settings", denied);
await check("anon cannot read devices", "anon", "select id from devices", denied);
await check("anon cannot read quotes", "anon", "select * from quotes", denied);
console.log("-- storage bucket");
await check("A can upload into own folder", A, "insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)", "ok:1", [`${A}/p1/original.jpg`, A]);
await check("A cannot upload into B's folder", A, "insert into storage.objects (bucket_id, name, owner) values ('photos', $1, $2)", (g) => g.startsWith("error:42501"), [`${B}/p1/original.jpg`, A]);
await c.query("insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${A}/p2/original.jpg`]);
await check("B cannot list A's photos", B, "select name from storage.objects where bucket_id='photos'", "rows:0");
await check("A lists own photos", A, "select name from storage.objects where bucket_id='photos'", "rows:1");
await check("B cannot delete A's stored photo", B, "delete from storage.objects where bucket_id='photos'", denied);
await check("B cannot rename A's stored photo", B, "update storage.objects set name='x' where bucket_id='photos'", "ok:0");
await check("users cannot read the server's renders bucket", A, "select name from storage.objects where bucket_id='renders'", "rows:0");
// Scheduler (0010): app users can't fire the tick, read its secrets, see the job or make HTTP calls.
await check("user cannot fire the job tick", A, "select private.call_tick()", "error:42501");
await check("anon cannot fire the job tick", "anon", "select private.call_tick()", "error:42501");
await check("user cannot read Vault secrets", A, "select name from vault.decrypted_secrets", "error:42501");
await check("user cannot see the cron jobs", A, "select jobname from cron.job", "error:42501");
await check("photos bucket limited to 20 MB images", "admin", "select 1 from storage.buckets where id='photos' and file_size_limit=20971520 and 'image/jpeg'=any(allowed_mime_types)", "rows:1");
await c.query("rollback");
// pg_net is owned by supabase_admin and executable by PUBLIC (Supabase's default, which `postgres`
// can't revoke). App users can't reach it because the API only serves the public schema, so check there.
{
  const env = fs.readFileSync(path.join(process.cwd(), ".env.local"), "utf8");
  const get = (k) => env.match(new RegExp(`^${k}=(.*)$`, "m"))?.[1]?.trim();
  const r = await fetch(`${get("NEXT_PUBLIC_SUPABASE_URL")}/rest/v1/rpc/http_get`, {
    method: "POST",
    headers: { apikey: get("NEXT_PUBLIC_SUPABASE_ANON_KEY"), "Content-Profile": "net", "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://example.invalid" }),
  });
  const body = await r.json().catch(() => ({}));
  const ok = r.status === 406 && body.code === "PGRST106";
  ok ? pass++ : fail++;
  console.log(`${ok ? "PASS" : "FAIL"}  API does not expose pg_net (net schema)`.padEnd(66), `${r.status} ${body.code ?? ""}`);
  for (const schema of ["private", "vault", "cron"]) {
    const q = await fetch(`${get("NEXT_PUBLIC_SUPABASE_URL")}/rest/v1/rpc/call_tick`, { method: "POST", headers: { apikey: get("NEXT_PUBLIC_SUPABASE_ANON_KEY"), "Content-Profile": schema, "Content-Type": "application/json" }, body: "{}" });
    const b = await q.json().catch(() => ({}));
    const okq = q.status === 406 && b.code === "PGRST106";
    okq ? pass++ : fail++;
    console.log(`${okq ? "PASS" : "FAIL"}  API does not expose the ${schema} schema`.padEnd(66), `${q.status} ${b.code ?? ""}`);
  }
}
const left = await c.query("select (select count(*) from auth.users where email like '%@test.invalid') u, (select count(*) from settings where user_id = any($1)) s, (select count(*) from devices where hw_id = 'hw-a') d", [[A, B, C]]);
console.log(`\n${pass} passed, ${fail} failed | rolled back; leftovers: ${JSON.stringify(left.rows[0])}`);
await c.end();
if (fail) process.exitCode = 1;
