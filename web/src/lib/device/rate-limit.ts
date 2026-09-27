import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Sliding-window limit backed by Postgres, so it holds across serverless instances.
 * Records the attempt, then returns false if more than `max` happened within `windowSec`.
 */
export async function allow(key: string, max: number, windowSec: number): Promise<boolean> {
  const db = createAdminClient();
  const since = new Date(Date.now() - windowSec * 1000).toISOString();
  const ins = await db.from("rate_events").insert({ key });
  const { count, error } = await db.from("rate_events").select("*", { count: "exact", head: true }).eq("key", key).gte("at", since);
  if (ins.error || error || count === null) return false; // fail closed: a limiter that can't count must not wave everyone through
  // Opportunistic cleanup of old rows (cheap; indexed).
  if (Math.random() < 0.05) {
    await db.from("rate_events").delete().lt("at", new Date(Date.now() - 24 * 3600 * 1000).toISOString());
  }
  return (count ?? 0) <= max;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "local";
}
