import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Sign-in connections to Google (calendar) and Microsoft 365 (Outlook calendar + optional email),
 * read-only. Only these fixed endpoints are called. Refresh tokens are encrypted at rest
 * (AES-256-GCM with CALENDAR_TOKEN_KEY) and never leave the server. `OAUTH_TEST_BASE` points every
 * provider at a local mock for the e2e test; it is ignored on Vercel.
 */
export type Provider = "google" | "microsoft";
export const PROVIDERS: Provider[] = ["google", "microsoft"];
export const PROVIDER_NAMES: Record<Provider, string> = { google: "Google", microsoft: "Microsoft 365" };

const testBase = process.env.VERCEL ? null : (process.env.OAUTH_TEST_BASE ?? null);

const CONFIG = {
  google: {
    auth: testBase ? `${testBase}/google/auth` : "https://accounts.google.com/o/oauth2/v2/auth",
    token: testBase ? `${testBase}/google/token` : "https://oauth2.googleapis.com/token",
    revoke: testBase ? `${testBase}/google/revoke` : "https://oauth2.googleapis.com/revoke",
    api: testBase ? `${testBase}/google/calendar/v3` : "https://www.googleapis.com/calendar/v3",
    calendarScope: "https://www.googleapis.com/auth/calendar.readonly",
    scopes: () => ["openid", "email", "https://www.googleapis.com/auth/calendar.readonly"],
    extra: { access_type: "offline", prompt: "consent", include_granted_scopes: "false" } as Record<string, string>,
    id: () => process.env.GOOGLE_CLIENT_ID,
    secret: () => process.env.GOOGLE_CLIENT_SECRET,
  },
  microsoft: {
    auth: testBase ? `${testBase}/microsoft/auth` : "https://login.microsoftonline.com/common/oauth2/v2.0/authorize",
    token: testBase ? `${testBase}/microsoft/token` : "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    revoke: null,
    api: testBase ? `${testBase}/microsoft/v1.0` : "https://graph.microsoft.com/v1.0",
    calendarScope: "Calendars.Read",
    // Email is asked for only when the user turns email tasks on (least privilege).
    scopes: (mail: boolean) => ["openid", "email", "profile", "offline_access", "User.Read", "Calendars.Read", ...(mail ? ["Mail.Read"] : [])],
    extra: { prompt: "select_account", response_mode: "query" } as Record<string, string>,
    id: () => process.env.MICROSOFT_CLIENT_ID,
    secret: () => process.env.MICROSOFT_CLIENT_SECRET,
  },
} as const;

export const apiBase = (p: Provider) => CONFIG[p].api;

export class ReconnectError extends Error {} // the connection is gone (revoked, expired): connect again

export function tokenKey(): Buffer | null {
  const k = process.env.CALENDAR_TOKEN_KEY ? Buffer.from(process.env.CALENDAR_TOKEN_KEY, "base64") : null;
  return k && k.length === 32 ? k : null;
}

export function configured(p: Provider) {
  return !!(CONFIG[p].id() && CONFIG[p].secret() && tokenKey());
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", tokenKey()!, iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

export function decryptToken(stored: string): string {
  const [v, iv, tag, enc] = stored.split(".");
  if (v !== "v1") throw new Error("unknown token format");
  const d = createDecipheriv("aes-256-gcm", tokenKey()!, Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc, "base64")), d.final()]).toString("utf8");
}

export function authUrl(p: Provider, redirectUri: string, state: string, opts: { mail?: boolean; loginHint?: string } = {}) {
  const c = CONFIG[p];
  const q = new URLSearchParams({ client_id: c.id()!, redirect_uri: redirectUri, response_type: "code", scope: c.scopes(!!opts.mail).join(" "), state, ...c.extra });
  if (opts.loginHint) q.set("login_hint", opts.loginHint);
  return `${c.auth}?${q}`;
}

async function tokenRequest(p: Provider, body: Record<string, string>) {
  const c = CONFIG[p];
  const res = await fetch(c.token, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: c.id()!, client_secret: c.secret()!, ...body }),
    signal: AbortSignal.timeout(15000),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) {
    if (json.error === "invalid_grant" || json.error === "interaction_required") throw new ReconnectError(`${PROVIDER_NAMES[p]} access was removed or expired. Connect again.`);
    throw new Error(`${p} token: ${res.status} ${json.error ?? ""}`);
  }
  return json;
}

function emailFromIdToken(idToken: string | undefined) {
  try {
    const claims = JSON.parse(Buffer.from((idToken ?? "").split(".")[1] ?? "", "base64url").toString("utf8"));
    return String(claims.email || claims.preferred_username || "");
  } catch {
    return "";
  }
}

/** Code → refresh token, granted scopes and the account's email (id_token received over TLS from the provider). */
export async function exchangeCode(p: Provider, code: string, redirectUri: string, askedMail = false) {
  const t = await tokenRequest(p, { code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  const scopes = (t.scope ?? "").split(" ").map((s) => s.toLowerCase());
  // Microsoft may omit `scope` (optional per its docs): then it granted what was asked.
  const has = (s: string) => (!t.scope && p === "microsoft" ? s !== "Mail.Read" || askedMail : scopes.some((x) => x === s.toLowerCase() || x.endsWith(`/${s.toLowerCase()}`)));
  if (!has(CONFIG[p].calendarScope)) throw new ReconnectError("Calendar access wasn't allowed. Connect again and allow calendar access.");
  if (!t.refresh_token) throw new Error(`${p}: no refresh token`);
  return { refreshToken: t.refresh_token, email: (emailFromIdToken(t.id_token) || `${PROVIDER_NAMES[p]} account`).slice(0, 320), mail: has("Mail.Read") };
}

/** A fresh access token. Microsoft rotates refresh tokens: the new one is returned to be stored. */
export async function refreshAccess(p: Provider, refreshToken: string): Promise<{ accessToken: string; newRefreshToken: string | null }> {
  const t = await tokenRequest(p, { refresh_token: refreshToken, grant_type: "refresh_token" });
  return { accessToken: t.access_token, newRefreshToken: t.refresh_token && t.refresh_token !== refreshToken ? t.refresh_token : null };
}

export async function revoke(p: Provider, refreshToken: string) {
  const url = CONFIG[p].revoke; // Microsoft has no token revocation endpoint; deleting our copy ends access
  if (url) await fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: refreshToken }), signal: AbortSignal.timeout(10000) }).catch(() => {});
}
