import { timingSafeEqual } from "node:crypto";
import { tick, type JobName } from "@/lib/data/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // first news run digests several stories

const JOBS: JobName[] = ["weather", "schwab", "quotes", "sports", "events", "news", "captions", "commute", "calendar", "mail", "render"];

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduler entry point (Supabase pg_cron calls it once a day, migration 0051, with `Authorization: Bearer $CRON_SECRET`).
 * `?force=weather,news` runs exactly those jobs now; `&user=<id>` scopes the run to one user.
 */
async function handle(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const force = (new URL(req.url).searchParams.get("force") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is JobName => (JOBS as string[]).includes(s));
  const started = Date.now();
  // `?user=<uuid>` limits the run to one user's data (the live test): nobody else's photos,
  // holdings or frames are touched, and the global schedule isn't moved.
  const user = new URL(req.url).searchParams.get("user");
  if (user && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(user)) {
    return Response.json({ error: "invalid user" }, { status: 400 });
  }
  const results = await tick(force, user ? { userId: user } : {});
  return Response.json({ ms: Date.now() - started, results });
}

export const GET = handle;
export const POST = handle;
