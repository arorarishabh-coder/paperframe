import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { isAllowed, NOT_INVITED } from "@/lib/access";
import { allow } from "@/lib/device/rate-limit";
import { ensureSettings } from "@/lib/settings";

export const runtime = "nodejs";

/** Signed-in user enters the 6-digit code shown on their frame. */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Sign in first." }, { status: 401 });
  if (!(await isAllowed(user.email))) return Response.json({ error: NOT_INVITED }, { status: 403 });

  // 5 tries per 15 minutes per account: guessing a live 6-digit code becomes impractical.
  if (!(await allow(`claim:${user.id}`, 5, 15 * 60))) {
    return Response.json({ error: "Too many tries. Wait 15 minutes, then try again." }, { status: 429 });
  }
  const body = await req.json().catch(() => null);
  const code = String(body?.code ?? "").replace(/\D/g, "");
  if (code.length !== 6) return Response.json({ error: "Enter the 6 digits shown on your frame." }, { status: 400 });

  const db = createAdminClient();
  const { data: device } = await db
    .from("devices")
    .update({ user_id: user.id, claimed_at: new Date().toISOString(), claim_code: null, claim_expires_at: null })
    .eq("claim_code", code)
    .is("user_id", null) // never take over a claimed frame
    .gt("claim_expires_at", new Date().toISOString())
    .select("id, name")
    .maybeSingle();
  if (!device) {
    return Response.json(
      { error: "That code doesn't match a frame waiting to connect. Check the code on the frame (it changes every 15 minutes) and try again." },
      { status: 404 },
    );
  }
  await ensureSettings(user.id);
  return Response.json({ device });
}
