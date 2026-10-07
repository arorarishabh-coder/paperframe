// Charles Schwab holdings (7.5): Connect Schwab through the real sign-in round trip against a local
// mock of Schwab's OAuth + Trader API. Positions become holdings (options/cash left out, account
// numbers never stored), manual holdings step aside on the frame, Hide survives a resync, a sold
// position disappears, forged callbacks, an expired sign-in (frame + app reminder), disconnect.
//
// The server must run with the mock and fake app ids (the real Schwab keys are never used):
//   OAUTH_TEST_BASE=http://127.0.0.1:3999 SCHWAB_CLIENT_ID=test-s SCHWAB_CLIENT_SECRET=test-s-secret \
//   NEXT_DIST_DIR=.next-e2e npx next start -p 3002
// Fake tickers only (ZZ*), so the real quote pipeline never prices them and no real user is touched.
import fs from "node:fs";
import http from "node:http";
import { createDecipheriv } from "node:crypto";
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
const MOCK_PORT = 3999;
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
const decrypt = (stored) => {
  const [, iv, tag, enc] = stored.split(".");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(env.CALENDAR_TOKEN_KEY, "base64"), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
};

// ---------------------------------------------------------------- mock Schwab
const BASIC = `Basic ${Buffer.from("test-s:test-s-secret").toString("base64")}`;
const seen = { authorize: null, refreshes: 0, badAuth: 0, orders: 0 };
let soldZZB = false;
let weird = false; // answer 200 with an error object instead of the account list
const pos = (symbol, assetType, qty, avg, extra = {}) => ({ longQuantity: qty, shortQuantity: 0, averagePrice: avg, marketValue: qty * avg, instrument: { symbol, assetType, ...extra } });
const accounts = () => [
  {
    securitiesAccount: {
      type: "MARGIN",
      accountNumber: "12345678",
      positions: [
        pos("ZZA", "EQUITY", 10, 101.5),
        ...(soldZZB ? [] : [pos("ZZB", "COLLECTIVE_INVESTMENT", 4, 50)]),
        pos("ZZA  261218C00100000", "OPTION", 1, 3.2), // an option: left out
        pos("ZZMMF", "CASH_EQUIVALENT", 500, 1), // cash sweep: left out
        { longQuantity: 0, shortQuantity: 10, averagePrice: 61.6, marketValue: -760.5, instrument: { symbol: "ZZS", assetType: "EQUITY" } }, // a short: counted, negative
      ],
      currentBalances: { liquidationValue: 99999, cashBalance: -1500.25, moneyMarketFund: 500 },
    },
  },
  { securitiesAccount: { type: "CASH", accountNumber: "87654321", currentBalances: { liquidationValue: 1000, cashBalance: 250 }, positions: [pos("ZZA", "EQUITY", 2, 90), pos("ZZC/B", "EQUITY", 3, 20)] } },
];
const mock = http.createServer(async (rq, rs) => {
  const url = new URL(rq.url, `http://127.0.0.1:${MOCK_PORT}`);
  const body = await new Promise((r) => {
    let b = "";
    rq.on("data", (c) => (b += c));
    rq.on("end", () => r(new URLSearchParams(b)));
  });
  const json = (code, obj) => {
    rs.writeHead(code, { "Content-Type": "application/json" });
    rs.end(JSON.stringify(obj));
  };
  if (rq.method !== "GET" && !url.pathname.endsWith("/oauth/token")) seen.orders++; // anything that could change an account
  if (url.pathname === "/schwab/v1/oauth/authorize") {
    seen.authorize = Object.fromEntries(url.searchParams);
    // Schwab's codes end in "@" (URL-encoded as %40).
    rs.writeHead(302, { Location: `${url.searchParams.get("redirect_uri")}?${new URLSearchParams({ code: "s-code@", session: "x", state: url.searchParams.get("state") })}` });
    return rs.end();
  }
  if (url.pathname === "/schwab/v1/oauth/token") {
    if (rq.headers.authorization !== BASIC) return json(401, { error: "invalid_client" });
    if (body.get("grant_type") === "authorization_code") {
      if (body.get("code") !== "s-code@") return json(400, { error: "invalid_request" });
      return json(200, { access_token: "s-access-1", refresh_token: "s-refresh-1", expires_in: 1800, token_type: "Bearer", scope: "api" });
    }
    if (body.get("refresh_token") === "s-refresh-expired") return json(400, { error: "refresh_token_authentication_error" });
    seen.refreshes++;
    return json(200, { access_token: "s-access-2", refresh_token: body.get("refresh_token"), expires_in: 1800 });
  }
  if (url.pathname === "/schwab/trader/v1/accounts") {
    if (!/^Bearer s-access-[12]$/.test(rq.headers.authorization ?? "")) {
      seen.badAuth++;
      return json(401, {});
    }
    if (url.searchParams.get("fields") !== "positions") return json(400, {});
    return json(200, weird ? { errors: [{ title: "busy" }] } : accounts());
  }
  json(404, {});
});
await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));

const stamp = Date.now().toString(36);
const users = [];
const emails = [];
async function user(tag) {
  const email = `e2e-schwab-${tag}-${stamp}@paperframe.invalid`;
  const password = `Pf-${Math.random()}-X!`;
  await admin.from("allowed_emails").insert({ email, note: "e2e (temporary)" });
  emails.push(email);
  const { data } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  users.push(data.user.id);
  const jar = new Map();
  const ssr = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { realtime, cookies: { getAll: () => [...jar].map(([name, value]) => ({ name, value })), setAll: (l) => l.forEach(({ name, value }) => jar.set(name, value)) } });
  await signInTestUser(admin, ssr, email);
  return { id: data.user.id, cookies: [...jar].map(([name, value]) => ({ name, value, domain: new URL(BASE).hostname, path: "/" })), header: [...jar].map(([n, v]) => `${n}=${v}`).join("; ") };
}
const tick = async (force, uid) =>
  fetch(`${BASE}/api/jobs/tick?${new URLSearchParams({ force, user: uid })}`, { method: "POST", headers: { Authorization: `Bearer ${env.CRON_SECRET}` } }).then((r) => r.json());
const lotsOf = async (uid) => (await admin.from("portfolio_lots").select("id, ticker, shares, cost_basis, account_label, hidden, connection_provider").eq("user_id", uid).order("ticker")).data ?? [];

let deviceId;
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "C:/Program Files/Google/Chrome/Application/chrome.exe" });
try {
  const owner = await user("owner");
  const reg = await (await fetch(BASE + "/api/device/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hw_id: `schwab-test-${stamp}`, agent_version: "0.1.0" }) })).json();
  deviceId = reg.device_id;
  await fetch(BASE + "/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json", Cookie: owner.header }, body: JSON.stringify({ code: reg.claim_code }) });
  // A manual holding from before Schwab: kept, but off the frame while Schwab is connected.
  await admin.from("portfolio_lots").insert({ user_id: owner.id, ticker: "ZZMAN", shares: 7 });
  // Fake quotes for the fake tickers, so the frame's portfolio page has numbers.
  for (const [t, last] of [["ZZA", 110], ["ZZB", 52], ["ZZC.B", 21], ["ZZMAN", 5]]) await admin.from("quotes").upsert({ ticker: t, name: `${t} Corp`, last, prev_close: last - 1, change_pct: 1, source: "test", as_of: new Date().toISOString() });

  const errs = [];
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.addCookies(owner.cookies);
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("dialog", (d) => d.accept());
  p.on("console", (m) => /Refused|Content Security/.test(m.text()) && errs.push(m.text()));
  await p.goto(BASE + "/app/portfolio", { waitUntil: "networkidle" });
  const card = p.locator("section", { has: p.getByRole("heading", { name: "Charles Schwab" }) });
  check("Portfolio has the Charles Schwab card", (await card.count()) === 1);
  check("it says read-only before connecting", /Read-only/.test(await card.innerText()));

  // ---------- connect
  await card.getByRole("link", { name: "Connect Schwab" }).click();
  await p.waitForURL(/\/app\/portfolio/, { timeout: 60000 });
  await p.waitForLoadState("networkidle");
  check("authorize asked for read-only with a state and the exact callback", seen.authorize?.scope === "readonly" && !!seen.authorize?.state && seen.authorize?.redirect_uri === `${BASE}/api/connect/schwab/callback`, JSON.stringify(seen.authorize));
  check("round trip ends connected", (await card.getByRole("status").first().innerText()).includes("Schwab connected"));
  check("URL is clean after the round trip", !p.url().includes("schwab="));
  const { data: link } = await admin.from("oauth_links").select("refresh_token_enc, expires_at, account_email").eq("user_id", owner.id).eq("provider", "schwab").single();
  check("refresh token stored encrypted", !link.refresh_token_enc.includes("s-refresh") && decrypt(link.refresh_token_enc) === "s-refresh-1");
  const days = (new Date(link.expires_at).getTime() - Date.now()) / 86400e3;
  check("sign-in expiry recorded as 7 days", days > 6.9 && days <= 7, days.toFixed(2));
  let lots = await lotsOf(owner.id);
  const synced = lots.filter((l) => l.connection_provider === "schwab");
  check(
    "positions became holdings: per account, options + cash left out, BRK-style '/' symbols fixed",
    synced.length === 5 && synced.some((l) => l.ticker === "ZZS" && Number(l.shares) === -10) && synced.some((l) => l.ticker === "ZZC.B") && !synced.some((l) => /ZZMMF| /.test(l.ticker)) && synced.filter((l) => l.ticker === "ZZA").length === 2,
    JSON.stringify(synced.map((l) => `${l.ticker}@${l.account_label}`)),
  );
  check("average cost per share kept", synced.find((l) => l.ticker === "ZZA" && l.account_label.endsWith("678"))?.cost_basis == 101.5);
  check("account numbers never stored (only the last 3 digits)", synced.every((l) => /^Schwab ··\d{3}$/.test(l.account_label)) && !JSON.stringify(lots).includes("12345678"), JSON.stringify(synced.map((l) => l.account_label)));
  const { data: bal } = await admin.from("oauth_links").select("account_value, cash").eq("user_id", owner.id).eq("provider", "schwab").single();
  check("account summary stored: accounts value and cash & cash investments, summed over accounts", Number(bal.account_value) === 100999 && Number(bal.cash) === -750.25, JSON.stringify(bal));
  check("the manual holding is kept", lots.some((l) => l.ticker === "ZZMAN" && l.connection_provider === null));
  check("nothing but sign-in + reading accounts was called (no orders)", seen.orders === 0 && seen.badAuth === 0);

  // ---------- app screen
  await p.reload({ waitUntil: "networkidle" });
  const holdings = p.locator("section", { has: p.getByRole("heading", { name: "Holdings" }) });
  const zza = holdings.getByRole("row", { name: /ZZA/ }).first();
  check("synced rows have Hide but no Edit/Delete", (await zza.getByRole("button", { name: "Hide" }).count()) === 1 && (await zza.getByRole("button", { name: /Edit|Delete/ }).count()) === 0);
  check("manual row says it's off the frame", /not on the frame while Schwab is connected/.test(await holdings.getByRole("row", { name: /ZZMAN/ }).innerText()));
  const total = await p.locator("text=/\\$[0-9,]+/").first().innerText();
  check("summary counts only Schwab holdings (10+2)×110 + 4×52 + 3×21 (ZZS has no quote)", total.includes("1,591"), total);
  check("card shows when to reconnect", /reconnect in 7 days/.test(await card.innerText()), await card.innerText());
  await p.screenshot({ path: SHOTS + "schwab-connected.png", fullPage: true });
  await ctx.close();
  const m = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  await m.addCookies(owner.cookies);
  const mp = await m.newPage();
  await mp.goto(BASE + "/app/portfolio", { waitUntil: "networkidle" });
  check("mobile: no sideways scroll", await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  await mp.screenshot({ path: SHOTS + "schwab-mobile.png", fullPage: true });
  await m.close();

  // QA P0: the calendar job must ignore Schwab connections.
  const rc = await tick("calendar", owner.id);
  check("calendar job still runs with a Schwab link present", rc.results?.some((x) => x.job === "calendar" && x.ok), JSON.stringify(rc));
  // QA P2: an odd answer from Schwab never wipes the holdings.
  const n0 = (await lotsOf(owner.id)).length;
  weird = true;
  await tick("schwab", owner.id);
  weird = false;
  check("a non-list answer from Schwab keeps the holdings", (await lotsOf(owner.id)).length === n0);
  await admin.from("oauth_links").update({ last_error: null }).eq("user_id", owner.id).eq("provider", "schwab");

  // Hide survives a resync; a sold position disappears.
  await admin.from("portfolio_lots").update({ hidden: true }).eq("user_id", owner.id).eq("ticker", "ZZC.B");
  soldZZB = true;
  const r1 = await tick("schwab", owner.id);
  check("the scheduled job syncs (refresh token used)", r1.results?.some((x) => x.job === "schwab" && x.ok) && seen.refreshes >= 2, JSON.stringify(r1));
  lots = await lotsOf(owner.id);
  check("sold position removed, hidden one still hidden", !lots.some((l) => l.ticker === "ZZB") && lots.find((l) => l.ticker === "ZZC.B")?.hidden === true);

  // Users can't edit or delete synced rows through the app's own actions/API either.
  const own = createServerClient(U, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, { realtime, cookies: { getAll: () => owner.cookies.map(({ name, value }) => ({ name, value })), setAll: () => {} } });
  const zzaId = lots.find((l) => l.ticker === "ZZA").id;
  const { error: upErr } = await own.from("portfolio_lots").update({ shares: 999 }).eq("id", zzaId);
  check("database refuses changing a synced holding's shares", !!upErr);

  // ---------- the frame
  const frameNote = async () => {
    await tick("render", owner.id);
    const { data } = await admin.from("rendered_pages").select("etag").eq("user_id", owner.id).eq("page", "portfolio").maybeSingle();
    return data;
  };
  const before = await frameNote();
  check("the frame has a portfolio page from Schwab holdings", !!before);

  // ---------- an expired sign-in
  await admin.from("oauth_links").update({ expires_at: new Date(Date.now() - 60e3).toISOString() }).eq("user_id", owner.id).eq("provider", "schwab");
  const r2 = await tick("schwab", owner.id);
  check("an expired sign-in is skipped by the job (no calls)", r2.results?.some((x) => x.job === "schwab") && seen.refreshes === 2, JSON.stringify(r2));
  const after = await frameNote();
  check("the frame page changes (reconnect line) and keeps the last holdings", !!after && after.etag !== before.etag && (await lotsOf(owner.id)).some((l) => l.connection_provider === "schwab"));
  const c2 = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await c2.addCookies(owner.cookies);
  const p2 = await c2.newPage();
  p2.on("dialog", (d) => d.accept());
  p2.on("pageerror", (e) => errs.push(e.message));
  await p2.goto(BASE + "/app/portfolio", { waitUntil: "networkidle" });
  const card2 = p2.locator("section", { has: p2.getByRole("heading", { name: "Charles Schwab" }) });
  check("app shows the expired sign-in and a Reconnect button", /sign-in expired/i.test(await card2.getByRole("alert").innerText()) && (await card2.getByRole("link", { name: "Reconnect Schwab" }).count()) === 1);
  await p2.screenshot({ path: SHOTS + "schwab-expired.png", fullPage: true });

  // Reconnecting refreshes everything.
  await card2.getByRole("link", { name: "Reconnect Schwab" }).click();
  await p2.waitForURL(/\/app\/portfolio/, { timeout: 60000 });
  await p2.waitForLoadState("networkidle");
  const { data: l4 } = await admin.from("oauth_links").select("expires_at, last_error").eq("user_id", owner.id).eq("provider", "schwab").single();
  check("reconnecting restores 7 days and clears the error", (new Date(l4.expires_at).getTime() - Date.now()) / 86400e3 > 6.9 && !l4.last_error);

  // ---------- forged callbacks
  const forged = await fetch(`${BASE}/api/connect/schwab/callback?code=evil&state=forged`, { headers: { Cookie: owner.header }, redirect: "manual" });
  check("a forged callback is refused", forged.status === 307 && /schwab=expired/.test(forged.headers.get("location") ?? ""));
  const anon = await fetch(`${BASE}/api/connect/schwab/start`, { redirect: "manual" });
  check("start needs a signed-in user", /\/login/.test(anon.headers.get("location") ?? ""));

  // ---------- disconnect
  await p2.reload({ waitUntil: "networkidle" });
  await card2.getByRole("button", { name: "Disconnect" }).click();
  await card2.getByRole("status").waitFor();
  const { data: gone } = await admin.from("oauth_links").select("user_id").eq("user_id", owner.id).eq("provider", "schwab");
  lots = await lotsOf(owner.id);
  check("disconnect removes the sign-in and the synced holdings, keeps the manual one", !gone?.length && lots.length === 1 && lots[0].ticker === "ZZMAN");
  await c2.close();
  check("no page errors", errs.length === 0, errs.join(" | "));
} finally {
  await browser.close();
  mock.close();
  if (deviceId) await admin.from("devices").delete().eq("id", deviceId);
  for (const id of users) {
    const { data: dirs } = await admin.storage.from("renders").list(id);
    for (const d of dirs ?? []) {
      const { data: fs2 } = await admin.storage.from("renders").list(`${id}/${d.name}`);
      if (fs2?.length) await admin.storage.from("renders").remove(fs2.map((f) => `${id}/${d.name}/${f.name}`));
    }
    await admin.auth.admin.deleteUser(id).catch(() => {});
  }
  await admin.from("quotes").delete().in("ticker", ["ZZA", "ZZB", "ZZC.B", "ZZMAN", "ZZS"]);
  await admin.from("quote_history").delete().in("ticker", ["ZZA", "ZZB", "ZZC.B", "ZZMAN", "ZZS"]);
  await admin.from("allowed_emails").delete().in("email", emails);
  await admin.from("rate_events").delete().or(["key.like.register:%", ...users.flatMap((u) => [`key.eq.claim:${u}`, `key.eq.connect:${u}`, `key.eq.schwab-sync:${u}`])].join(","));
  console.log(`\n${pass} passed, ${fail} failed · cleaned up ${users.length} test account, its Schwab link, holdings, fake quotes and renders`);
}
process.exitCode = fail ? 1 : 0;
