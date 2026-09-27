/**
 * Only allow same-site relative paths as post-login destinations (no open redirects):
 * one leading "/", not followed by "/" or "\", then printable ASCII only (no spaces/tabs/controls).
 */
const SAFE = /^\/(?![/\\])[\x21-\x7e]*$/;

export function safeNext(next: string | null | undefined, fallback = "/app"): string {
  return next && SAFE.test(next) ? next : fallback;
}
