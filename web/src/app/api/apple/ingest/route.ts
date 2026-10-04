import { isAllowed } from "@/lib/access";
import { nightKey, ownerOfAppleKey, parseReminderLines, parseSleepLines, summarizeSleep } from "@/lib/apple";
import { queueRender } from "@/lib/data/queue-render";
import { allow, clientIp } from "@/lib/device/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 200_000;
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * POST from the user's iPhone Shortcut ("Paperframe Sync"):
 *   Authorization: Bearer <key from Settings → iPhone>
 *   { "sleep_raw": "START|END|STAGE\n…", "reminders_list": "Groceries", "reminders_raw": "TITLE|DUE\n…" }
 * Either part may be missing. Replies with what it understood, so the shortcut can show it.
 */
export async function POST(req: Request) {
  try {
    return await ingest(req);
  } catch (e) {
    console.error("apple ingest failed:", (e as Error).message); // never the payload (health data)
    return json({ ok: false, error: "Something went wrong. Try again later." }, 500);
  }
}

async function ingest(req: Request) {
  if (!(await allow(`apple-ip:${clientIp(req)}`, 60, 3600))) return json({ ok: false, error: "Too many requests; try again later." }, 429);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ ok: false, error: "Too much data in one sync." }, 413);
  const header = req.headers.get("authorization") ?? "";
  const owner = header.startsWith("Bearer ") ? await ownerOfAppleKey(header.slice(7).trim()) : null;
  if (!owner) return json({ ok: false, error: "Unknown key. Make a new one in Paperframe → Settings → iPhone." }, 401);
  const db = createAdminClient();
  const { data: u } = await db.auth.admin.getUserById(owner);
  if (!(await isAllowed(u.user?.email))) return json({ ok: false, error: "This Paperframe account no longer has access." }, 403);
  if (!(await allow(`apple:${owner}`, 30, 3600))) return json({ ok: false, error: "Too many syncs this hour; try again later." }, 429);

  const text = await req.text();
  if (Buffer.byteLength(text) > MAX_BYTES) return json({ ok: false, error: "Too much data in one sync." }, 413);
  let body: Record<string, unknown>;
  try {
    body = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return json({ ok: false, error: "The shortcut didn't send JSON. Check the 'Request Body' is set to JSON." }, 400);
  }

  const { data: s } = await db.from("settings").select("timezone").eq("user_id", owner).maybeSingle();
  const tz = (s?.timezone as string | undefined) ?? "America/Chicago";
  const now = new Date().toISOString();
  const result: Record<string, unknown> = { ok: true };

  if (body.sleep_raw !== undefined) {
    const lines = typeof body.sleep_raw === "string" ? body.sleep_raw.split(/\r?\n/).filter((l) => l.trim()).length : 0;
    const samples = parseSleepLines(body.sleep_raw);
    const night = summarizeSleep(samples);
    if (night) {
      const key = nightKey(night.wake_at, tz);
      // A later sync with a narrower window must never replace a fuller night with a trimmed one.
      const { data: old } = await db.from("sleep_nights").select("asleep_min, in_bed_min, wake_at").eq("user_id", owner).eq("night", key).maybeSingle();
      const fuller = !old || (night.wake_at >= String(old.wake_at) && night.asleep_min >= Number(old.asleep_min) && (night.in_bed_min ?? 0) >= Number(old.in_bed_min ?? 0));
      if (fuller) {
        const { error } = await db.from("sleep_nights").upsert({ user_id: owner, night: key, ...night, received_at: now });
        if (error) throw new Error(error.message);
      }
      const m = night.asleep_min || night.in_bed_min || 0;
      result.sleep = { night: key, [night.asleep_min ? "asleep" : "in_bed"]: `${Math.floor(m / 60)} h ${m % 60} m`, stages: night.deep_min !== null, kept: fuller ? "new" : "existing (fuller)" };
    } else if (lines && !samples.length) {
      result.sleep = "Dates had no time. In the shortcut, set each date to ISO 8601 and turn on 'Include ISO 8601 Time'.";
    } else result.sleep = "no sleep found in the last 36 hours";
  }

  if (body.reminders_raw !== undefined) {
    const list = typeof body.reminders_list === "string" && body.reminders_list.trim() ? body.reminders_list.trim().slice(0, 40) : "Reminders";
    const items = parseReminderLines(body.reminders_raw);
    const { error } = await db.from("reminder_lists").upsert({ user_id: owner, list_name: list, items, received_at: now });
    if (error) throw new Error(error.message);
    result.reminders = `${items.length} open in ${list}`;
  }

  await db.from("apple_links").update({ last_sync_at: now }).eq("user_id", owner);
  queueRender(owner);
  return json(result);
}
