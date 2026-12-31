import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed, NOT_INVITED } from "@/lib/access";
import { allow } from "@/lib/device/rate-limit";
import { wakeFrames } from "@/lib/device/wake";

const PAGES = ["morning", "agenda", "day", "meds", "home", "world", "weather", "photos", "portfolio", "sports", "events", "news", "word", "idiom", "history", "poem", "sky", "notes", "commute", "reminders"];

export const runtime = "nodejs";

/**
 * "Sync now": the owner's frame checks in at once (woken over its Realtime topic, lib/device/wake.ts)
 * and redraws; if the wake doesn't get through, at its daily check-in.
 * With `page` ("Show on frame"), it also jumps to that page and holds it like a button press.
 */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!(await isAllowed(user.email))) return Response.json({ error: NOT_INVITED }, { status: 403 });
  if (!(await allow(`push:${user.id}`, 10, 60))) return Response.json({ error: "Easy there. Try again in a minute." }, { status: 429 });

  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";
  const page = body?.page ?? null;
  if (page !== null && !PAGES.includes(page)) return Response.json({ error: "Unknown page." }, { status: 400 });
  const { data } = await createAdminClient()
    .from("devices")
    .update({ push_requested_at: new Date().toISOString(), push_page: page })
    .eq("id", id)
    .eq("user_id", user.id) // only your own frame
    .select("id")
    .maybeSingle();
  if (!data) return Response.json({ error: "Frame not found on your account." }, { status: 404 });
  const woken = await wakeFrames([id]);
  return Response.json({ ok: true, woken });
}
