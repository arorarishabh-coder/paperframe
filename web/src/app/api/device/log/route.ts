import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed, NOT_INVITED } from "@/lib/access";

export const runtime = "nodejs";

/** Download the frame's most recent log lines (from its last check-in). */
export async function GET(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  if (!(await isAllowed(user.email))) return new Response(NOT_INVITED, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";

  const { data } = await createAdminClient()
    .from("devices")
    .select("name, log_tail, last_sync_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!data) return new Response("Frame not found on your account.", { status: 404 });

  const text = `${data.name} — log as of ${data.last_sync_at ?? "never"}\n\n${data.log_tail || "(no log received yet)"}\n`;
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": `attachment; filename="paperframe-log.txt"` },
  });
}
