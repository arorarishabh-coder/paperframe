import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed, NOT_INVITED } from "@/lib/access";
import { CLAIM_TTL_MS, newClaimCode } from "@/lib/device/tokens";

export const runtime = "nodejs";

/** Disconnect a frame from this account. It shows a fresh claim code at its next check-in. */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!(await isAllowed(user.email))) return Response.json({ error: NOT_INVITED }, { status: 403 });
  const body = await req.json().catch(() => null);
  const id = typeof body?.id === "string" ? body.id : "";

  const { data } = await createAdminClient()
    .from("devices")
    .update({
      user_id: null,
      claimed_at: null,
      claim_code: newClaimCode(),
      claim_expires_at: new Date(Date.now() + CLAIM_TTL_MS).toISOString(),
    })
    .eq("id", id)
    .eq("user_id", user.id) // only your own frame
    .select("id")
    .maybeSingle();
  if (!data) return Response.json({ error: "Frame not found on your account." }, { status: 404 });
  return Response.json({ ok: true });
}
