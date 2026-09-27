import type { NextRequest } from "next/server";

/**
 * The origin the browser actually used (localhost, LAN IP, or the deployed domain).
 * request.nextUrl.origin reflects the server's bind address (e.g. 0.0.0.0), which the browser can't reach.
 */
export function requestOrigin(request: NextRequest): string {
  const forwarded = process.env.VERCEL ? request.headers.get("x-forwarded-host") : null;
  const host = forwarded ?? request.headers.get("host");
  if (!host) return request.nextUrl.origin;
  const proto = (process.env.VERCEL && request.headers.get("x-forwarded-proto")) || request.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}
