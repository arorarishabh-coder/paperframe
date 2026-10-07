import "server-only";
import { isAllowed } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken, ReconnectError, tokenKey } from "./oauth";

/**
 * Charles Schwab holdings (PLAN 7.5): the Trader API, read-only. Only these fixed endpoints are
 * called and nothing ever places an order. Schwab's sign-in lasts 7 days and can't be extended, so
 * the connection stores its expiry and the app + frame ask for a reconnect in time. Positions are
 * synced into portfolio_lots (connection_provider 'schwab'); quotes and the frame page are shared
 * with manual holdings. `OAUTH_TEST_BASE` points at a local mock for the e2e test (never on Vercel).
 */
const testBase = process.env.VERCEL ? null : (process.env.OAUTH_TEST_BASE ?? null);
const AUTH = testBase ? `${testBase}/schwab/v1/oauth/authorize` : "https://api.schwabapi.com/v1/oauth/authorize";
const TOKEN = testBase ? `${testBase}/schwab/v1/oauth/token` : "https://api.schwabapi.com/v1/oauth/token";
const ACCOUNTS = testBase ? `${testBase}/schwab/trader/v1/accounts?fields=positions` : "https://api.schwabapi.com/trader/v1/accounts?fields=positions";

export const SCHWAB_LOGIN_DAYS = 7;
export const SCHWAB_EVERY_MIN = 60; // outside market hours
export const SCHWAB_MARKET_EVERY_MIN = 15; // US market hours: Schwab's prices and day change move
const TICKER = /^[A-Z][A-Z0-9.\-]{0,9}$/;
const KINDS = new Set(["EQUITY", "COLLECTIVE_INVESTMENT", "MUTUAL_FUND"]); // ETFs come back as COLLECTIVE_INVESTMENT

export type SchwabLink = { user_id: string; refresh_token_enc: string; expires_at: string | null; last_ok_at: string | null; last_error: string | null; account_value?: number | null; cash?: number | null; market_value?: number | null; day_change?: number | null; cost_basis?: number | null };
export type SchwabStatus = { state: "off" | "ok" | "soon" | "expired"; expiresAt: string | null; lastOkAt: string | null; error: string | null };

const id = () => process.env.SCHWAB_CLIENT_ID;
const secret = () => process.env.SCHWAB_CLIENT_SECRET;
export const schwabConfigured = () => !!(id() && secret() && tokenKey());

export function schwabAuthUrl(redirectUri: string, state: string) {
  return `${AUTH}?${new URLSearchParams({ client_id: id()!, redirect_uri: redirectUri, response_type: "code", scope: "readonly", state })}`;
}

async function token(body: Record<string, string>) {
  const refreshing = body.grant_type === "refresh_token";
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Authorization: `Basic ${Buffer.from(`${id()}:${secret()}`).toString("base64")}` },
    body: new URLSearchParams(body),
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) {
    // Only a refused refresh token means the user must sign in again. A bad app secret
    // (invalid_client) is our setup problem: it must not mark everyone's connection expired.
    if (refreshing && (res.status === 400 || res.status === 401) && json.error !== "invalid_client") throw new ReconnectError("Your Schwab sign-in expired. Reconnect Schwab.");
    if (!refreshing && res.status === 400 && json.error !== "invalid_client") throw new ReconnectError("Schwab didn't accept that sign-in. Connect again.");
    throw new Error(`schwab token: HTTP ${res.status} ${json.error ?? ""}`.trim());
  }
  if (!json.access_token) throw new Error("schwab token: no access token");
  return json;
}

export async function schwabExchange(code: string, redirectUri: string) {
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri });
  if (!t.refresh_token) throw new Error("schwab: no refresh token");
  return { refreshToken: t.refresh_token, accessToken: t.access_token };
}

export type SchwabPosition = {
  ticker: string;
  shares: number;
  avgCost: number | null;
  account: string;
  // Schwab's own numbers (0041): the frame shows these, not its own quote math.
  marketValue: number | null;
  price: number | null;
  dayChange: number | null;
  dayChangePct: number | null;
};
/** Schwab-style account totals over EVERY position (options and cash funds too), like its Account Summary. */
export type SchwabTotals = { accountValue: number | null; cash: number | null; marketValue: number | null; dayChange: number | null; costBasis: number | null };

/** Every account's long stock/ETF/fund positions. Options, bonds and cash are left out (counted in `skipped`). */
export async function fetchPositions(accessToken: string): Promise<{ positions: SchwabPosition[]; skipped: number } & SchwabTotals> {
  const res = await fetch(ACCOUNTS, { headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" }, signal: AbortSignal.timeout(20000), cache: "no-store" });
  if (!res.ok) throw new Error(`schwab accounts: HTTP ${res.status}`); // retried next hour; never wipes holdings
  const body = (await res.json()) as unknown;
  if (!Array.isArray(body)) throw new Error("schwab accounts: unexpected response"); // an error object must not read as "sold everything"
  const positions: SchwabPosition[] = [];
  let skipped = 0;
  // Account Summary: total accounts value (liquidation value) and cash & cash investments
  // (cash balance + money market funds; negative when on margin), summed over accounts.
  let accountValue: number | null = null;
  let marketValue: number | null = null;
  let dayChange: number | null = null;
  let costBasis: number | null = null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const add = (sum: number | null, v: number | null) => (v == null ? sum : (sum ?? 0) + v);
  for (const a of body) {
    const acct = (a as { securitiesAccount?: Record<string, unknown> })?.securitiesAccount;
    if (!acct) continue;
    const digits = String(acct.accountNumber ?? "").replace(/\D/g, "");
    const account = `Schwab ··${digits.slice(-3) || "?"}`; // never the full account number
    const bal = (acct.currentBalances ?? {}) as Record<string, unknown>;
    const lv = num(bal.liquidationValue);
    if (lv != null) accountValue = (accountValue ?? 0) + lv;
    for (const p of Array.isArray(acct.positions) ? (acct.positions as Record<string, unknown>[]) : []) {
      const inst = (p.instrument ?? {}) as Record<string, unknown>;
      const ticker = String(inst.symbol ?? "").trim().toUpperCase().replace("/", ".");
      const shares = Number(p.longQuantity ?? 0) - Number(p.shortQuantity ?? 0);
      // Totals count every position, shown or not (as Schwab's Account Summary does).
      const mv = num(p.marketValue);
      const avgP = num(p.averagePrice);
      marketValue = add(marketValue, mv);
      dayChange = add(dayChange, num(p.currentDayProfitLoss));
      // Options are priced per contract (×100): their cost is market value − open P/L when Schwab gives it.
      const openPL = num(p.longOpenProfitLoss) != null || num(p.shortOpenProfitLoss) != null ? (num(p.longOpenProfitLoss) ?? 0) + (num(p.shortOpenProfitLoss) ?? 0) : null;
      costBasis = add(costBasis, mv != null && openPL != null ? mv - openPL : avgP != null && Number.isFinite(shares) ? avgP * shares : null);
      // Shorts count (negative shares), as in Schwab's own totals.
      if (!KINDS.has(String(inst.assetType)) || !TICKER.test(ticker) || shares === 0 || !Number.isFinite(shares) || Math.abs(shares) > 1e9) {
        skipped++;
        continue;
      }
      const avg = Number(p.averagePrice);
      positions.push({
        ticker,
        shares,
        avgCost: Number.isFinite(avg) && avg > 0 ? avg : null,
        account,
        marketValue: mv,
        price: mv != null && shares ? Math.abs(mv / shares) : null,
        dayChange: num(p.currentDayProfitLoss),
        dayChangePct: num(p.currentDayProfitLossPercentage),
      });
    }
  }
  // Schwab's "Total cash & cash investments" is the accounts value minus the market value of everything held.
  const cash = accountValue != null && marketValue != null ? accountValue - marketValue : null;
  return { positions, skipped, accountValue, cash, marketValue, dayChange, costBasis };
}

/** Make the user's Schwab lots match `positions`, keeping each holding's hidden flag (and row, so its quote history stays). */
export async function saveSchwabLots(userId: string, positions: SchwabPosition[]) {
  const db = createAdminClient();
  const { data: old } = await db.from("portfolio_lots").select("id, ticker, account_label, hidden").eq("user_id", userId).eq("connection_provider", "schwab");
  const key = (t: string, a: string | null) => `${a ?? ""}|${t}`;
  // One row per account + ticker (Schwab can list the same symbol twice, e.g. long + short lots).
  const merged = new Map<string, SchwabPosition>();
  for (const p of positions) {
    const k = key(p.ticker, p.account);
    const prev = merged.get(k);
    if (!prev) merged.set(k, { ...p });
    else {
      const shares = prev.shares + p.shares;
      const cost = prev.avgCost != null && p.avgCost != null ? (prev.avgCost * prev.shares + p.avgCost * p.shares) / shares : null;
      const sum = (a: number | null, b: number | null) => (a == null && b == null ? null : (a ?? 0) + (b ?? 0));
      merged.set(k, { ...prev, shares, avgCost: cost, marketValue: sum(prev.marketValue, p.marketValue), dayChange: sum(prev.dayChange, p.dayChange) });
    }
  }
  const byKey = new Map<string, { id: string }>();
  const extra: string[] = []; // duplicates (shouldn't exist with the unique index; cleaned up if they do)
  for (const r of old ?? []) {
    const k = key(r.ticker as string, r.account_label as string | null);
    if (byKey.has(k)) extra.push(r.id as string);
    else byKey.set(k, r as { id: string });
  }
  const must = (e: { message: string } | null) => {
    if (e) throw new Error(`schwab save: ${e.message}`);
  };
  for (const [k, p] of merged) {
    if (p.shares === 0) continue; // a long and a short that cancel out: nothing held (the old row, if any, is removed below)
    const row = { ticker: p.ticker, shares: p.shares, cost_basis: p.avgCost, account_label: p.account, market_value: p.marketValue, last_price: p.price, day_change: p.dayChange, day_change_pct: p.dayChangePct };
    const was = byKey.get(k);
    if (was) {
      must((await db.from("portfolio_lots").update(row).eq("id", was.id)).error);
      byKey.delete(k);
    } else {
      const { error } = await db.from("portfolio_lots").insert({ ...row, user_id: userId, connection_provider: "schwab" });
      // Another sync inserted it a moment ago (unique index): update that row instead.
      if (error?.code === "23505") must((await db.from("portfolio_lots").update(row).eq("user_id", userId).eq("connection_provider", "schwab").eq("account_label", p.account).eq("ticker", p.ticker)).error);
      else must(error);
    }
  }
  const gone = [...byKey.values()].map((r) => r.id).concat(extra);
  if (gone.length) must((await db.from("portfolio_lots").delete().in("id", gone)).error);
  return merged.size;
}

export async function getSchwabLink(userId: string): Promise<SchwabLink | null> {
  const { data } = await createAdminClient().from("oauth_links").select("user_id, refresh_token_enc, expires_at, last_ok_at, last_error, account_value, cash, market_value, day_change, cost_basis").eq("user_id", userId).eq("provider", "schwab").maybeSingle();
  return (data as SchwabLink | null) ?? null;
}

export function schwabStatus(link: SchwabLink | null, now = Date.now()): SchwabStatus {
  if (!link) return { state: "off", expiresAt: null, lastOkAt: null, error: null };
  const exp = link.expires_at ? new Date(link.expires_at).getTime() : 0;
  const expired = exp <= now || /reconnect/i.test(link.last_error ?? "");
  return {
    state: expired ? "expired" : exp - now < 2 * 86400e3 ? "soon" : "ok",
    expiresAt: link.expires_at,
    lastOkAt: link.last_ok_at,
    error: expired ? "Your Schwab sign-in expired. Reconnect Schwab." : link.last_error,
  };
}

/** One user's positions now. A lost sign-in is recorded on the link; the last synced holdings stay on the frame. */
export async function syncSchwab(link: SchwabLink, accessToken?: string): Promise<{ holdings: number; skipped: number }> {
  const db = createAdminClient();
  try {
    let access = accessToken;
    if (!access) {
      let refresh: string;
      try {
        refresh = decryptToken(link.refresh_token_enc);
      } catch {
        throw new ReconnectError("Reconnect Schwab to keep your holdings on the frame."); // e.g. the key changed
      }
      access = (await token({ grant_type: "refresh_token", refresh_token: refresh })).access_token;
    }
    const { positions, skipped, accountValue, cash, marketValue, dayChange, costBasis } = await fetchPositions(access);
    const holdings = await saveSchwabLots(link.user_id, positions);
    await db.from("oauth_links").update({ last_ok_at: new Date().toISOString(), last_error: null, account_value: accountValue, cash, market_value: marketValue, day_change: dayChange, cost_basis: costBasis }).eq("user_id", link.user_id).eq("provider", "schwab");
    return { holdings, skipped };
  } catch (e) {
    const msg = e instanceof ReconnectError ? e.message : "Couldn't reach Schwab. Trying again soon.";
    await db.from("oauth_links").update({ last_error: msg }).eq("user_id", link.user_id).eq("provider", "schwab");
    throw e;
  }
}

/** Save a new sign-in (the old one, if any, is replaced) and pull the holdings once. */
export async function connectSchwab(userId: string, c: { refreshToken: string; accessToken: string }) {
  const db = createAdminClient();
  const expires = new Date(Date.now() + SCHWAB_LOGIN_DAYS * 86400e3).toISOString();
  const row = { user_id: userId, provider: "schwab", account_email: "Charles Schwab", refresh_token_enc: encryptToken(c.refreshToken), connected_at: new Date().toISOString(), expires_at: expires, last_error: null };
  const { error } = await db.from("oauth_links").upsert(row, { onConflict: "user_id,provider" });
  if (error) throw new Error(`schwab link: ${error.message}`);
  // Connected even if the first pull fails (Schwab busy): the hourly job or Refresh tries again.
  try {
    return { ...(await syncSchwab({ user_id: userId, refresh_token_enc: row.refresh_token_enc, expires_at: expires, last_ok_at: null, last_error: null }, c.accessToken)), synced: true };
  } catch (e) {
    if (e instanceof ReconnectError) throw e;
    return { holdings: 0, skipped: 0, synced: false };
  }
}

export async function disconnectSchwab(userId: string) {
  const db = createAdminClient();
  await db.from("oauth_links").delete().eq("user_id", userId).eq("provider", "schwab"); // Schwab has no revoke endpoint; dropping our copy ends access
  await db.from("portfolio_lots").delete().eq("user_id", userId).eq("connection_provider", "schwab");
}

/** The scheduled job: every live connection (expired ones are skipped until the user reconnects). */
export async function refreshSchwab(opts: { userId?: string } = {}): Promise<{ succeeded: number; errors: string[] }> {
  if (!schwabConfigured()) return { succeeded: 0, errors: [] };
  const db = createAdminClient();
  let q = db.from("oauth_links").select("user_id, refresh_token_enc, expires_at, last_ok_at, last_error").eq("provider", "schwab").gt("expires_at", new Date().toISOString());
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data } = await q;
  const errors: string[] = [];
  let succeeded = 0;
  for (const link of (data ?? []) as SchwabLink[]) {
    if (/reconnect/i.test(link.last_error ?? "")) continue; // waits for the user
    const { data: u } = await db.auth.admin.getUserById(link.user_id);
    if (!(await isAllowed(u.user?.email))) continue;
    try {
      await syncSchwab(link);
      succeeded++;
    } catch (e) {
      errors.push(`schwab ${link.user_id.slice(0, 8)}: ${(e as Error).message}`);
    }
  }
  return { succeeded, errors };
}

/** The frame's line under the portfolio when the sign-in needs attention, else null. */
export function schwabFrameNote(s: SchwabStatus, timeZone: string): string | null {
  if (s.state === "expired") return "Schwab sign-in expired · reconnect in the app";
  if (s.state === "soon" && s.expiresAt && new Date(s.expiresAt).getTime() - Date.now() < 86400e3) {
    const day = new Date(s.expiresAt).toLocaleDateString("en-US", { weekday: "short", timeZone });
    return `Reconnect Schwab in the app by ${day}`;
  }
  return null;
}
