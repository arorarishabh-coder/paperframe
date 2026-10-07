import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { NextRequest } from "next/server";
import { PROVIDERS, type Provider } from "@/lib/data/oauth";

/** Shared pieces of the Connect Google / Microsoft 365 sign-in round trip. */
export const STATE_COOKIE = "pf_connect";
/** A sign-in round trip: the calendar providers, or Schwab (portfolio). */
export type Flow = Provider | "schwab";
const STATE_TTL_S = 600;

export function providerOf(raw: string): Provider | null {
  return (PROVIDERS as string[]).includes(raw) ? (raw as Provider) : null;
}

/**
 * The origin every redirect in the round trip uses. On Vercel: the canonical site URL (the one
 * registered with Google/Microsoft). Locally: the Host the browser used (Next reports localhost in
 * req.url even for 127.0.0.1, and the session + state cookies only exist on the browser's host).
 */
export function siteOrigin(req: NextRequest) {
  if (process.env.VERCEL && process.env.NEXT_PUBLIC_SITE_URL) return process.env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "");
  const host = req.headers.get("host");
  return host && /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `${req.nextUrl.protocol}//${host}` : req.nextUrl.origin;
}

export const redirectUri = (req: NextRequest, p: Flow) => `${siteOrigin(req)}/api/connect/${p}/callback`;
export const appUrl = (req: NextRequest, path: string) => new URL(path, siteOrigin(req));

/** A one-time state: the random value goes to the provider, its hash + who/what in an httpOnly cookie. */
export function newState(userId: string, p: Flow, mail: boolean) {
  const state = randomBytes(24).toString("base64url");
  const cookie = JSON.stringify({ h: hash(state), u: userId, p, m: mail, exp: Date.now() + STATE_TTL_S * 1000 });
  return { state, cookie: Buffer.from(cookie).toString("base64url"), maxAge: STATE_TTL_S };
}

export function checkState(cookie: string | undefined, state: string | null, userId: string, p: Flow): { mail: boolean } | null {
  if (!cookie || !state) return null;
  try {
    const c = JSON.parse(Buffer.from(cookie, "base64url").toString("utf8"));
    const a = Buffer.from(String(c.h));
    const b = Buffer.from(hash(state));
    if (a.length !== b.length || !timingSafeEqual(a, b) || c.u !== userId || c.p !== p || Date.now() > c.exp) return null;
    return { mail: !!c.m };
  } catch {
    return null;
  }
}

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
