import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requestOrigin } from "@/lib/origin";
import { isAllowed } from "@/lib/access";

/**
 * Not on the invite list: sign out, and remove the auth user Supabase auto-created on this first
 * Google sign-in (only if brand new and without data), so strangers don't accumulate as accounts.
 * Safe as a GET: it only acts when the current session is NOT allowed.
 */
export async function GET(request: NextRequest) {
  const origin = requestOrigin(request);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const allowed = user ? await isAllowed(user.email).catch(() => null) : false;
  if (allowed === null) return NextResponse.redirect(`${origin}/login?error=callback`); // lookup failed: never delete on doubt
  if (user && allowed) return NextResponse.redirect(`${origin}/app`);

  if (user) {
    await supabase.auth.signOut();
    const admin = createAdminClient();
    const fresh = Date.now() - new Date(user.created_at).getTime() < 10 * 60 * 1000;
    const { count } = await admin.from("settings").select("*", { count: "exact", head: true }).eq("user_id", user.id);
    if (fresh && !count) await admin.auth.admin.deleteUser(user.id);
  }
  return NextResponse.redirect(`${origin}/login?error=private`);
}
