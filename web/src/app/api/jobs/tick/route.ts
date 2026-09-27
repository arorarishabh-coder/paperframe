import { timingSafeEqual } from "node:crypto";
import { tick, type JobName } from "@/lib/data/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300; // first news run digests several stories

const JOBS: JobName[] = ["weather", "quotes", "news", "captions", "render"];

function authorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  const header = req.headers.get("authorization") ?? "";
  if (!secret || !header.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Scheduler entry point (Vercel Cron sends GET with `Authorization: Bearer $CRON_SECRET`).
 * `?force=weather,news` runs exactly those jobs now.
 */
async function handle(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const force = (new URL(req.url).searchParams.get("force") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s): s is JobName => (JOBS as string[]).includes(s));
  const started = Date.now();
  const results = await tick(force);
  return Response.json({ ms: Date.now() - started, results });
}

export const GET = handle;
export const POST = handle;
