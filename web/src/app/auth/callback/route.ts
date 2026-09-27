import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNext } from "@/lib/safe-next";
import { requestOrigin } from "@/lib/origin";
import { isAllowed } from "@/lib/access";

/** Google → Supabase → here with ?code=…; swap it for a session cookie, then enforce the invite list. */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const origin = requestOrigin(request);
  const next = safeNext(searchParams.get("next"));

  if (searchParams.get("error")) {
    return NextResponse.redirect(`${origin}/login?error=denied`);
  }
  const code = searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const allowed = await isAllowed(data.user?.email).catch(() => null);
      if (allowed === null) return NextResponse.redirect(`${origin}/login?error=callback`); // lookup failed: retry, never evict
      if (!allowed) return NextResponse.redirect(`${origin}/auth/denied`);
      return NextResponse.redirect(`${origin}${next}`);
    }
  }
  return NextResponse.redirect(`${origin}/login?error=callback`);
}
