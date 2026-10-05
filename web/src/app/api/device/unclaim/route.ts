import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed, NOT_INVITED } from "@/lib/access";
import { withFreshClaimCode } from "@/lib/device/claim-code";
import { forgetFrameWifi } from "@/lib/device/wifi";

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

  const db = createAdminClient();
  const { data } = await withFreshClaimCode((code, expiresAt) =>
    db
      .from("devices")
      .update({ user_id: null, claimed_at: null, claim_code: code, claim_expires_at: expiresAt, push_requested_at: null, push_page: null })
      .eq("id", id)
      .eq("user_id", user.id) // only your own frame
      .select("id")
      .maybeSingle(),
  );
  if (!data) return Response.json({ error: "Frame not found on your account." }, { status: 404 });
  await forgetFrameWifi(data.id); // the next owner never sees (or receives) this owner's networks
  return Response.json({ ok: true });
}
