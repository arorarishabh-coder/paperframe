import { NextResponse, type NextRequest } from "next/server";
import { isAllowed } from "@/lib/access";
import { appUrl, newState, providerOf, redirectUri, STATE_COOKIE } from "@/lib/connect-flow";
import { authUrl, configured } from "@/lib/data/oauth";
import { allow } from "@/lib/device/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** GET /api/connect/<google|microsoft>/start[?mail=1] → the provider's sign-in page. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const p = providerOf((await params).provider);
  const back = (q: string) => NextResponse.redirect(appUrl(req, `/app/settings?connect=${q}#connected-h`));
  if (!p) return back("unknown");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(appUrl(req, "/login?next=/app/settings"));
  if (!(await isAllowed(user.email))) return NextResponse.redirect(appUrl(req, "/auth/denied"));
  if (!configured(p)) return back(`${p}-not-set-up`);
  if (!(await allow(`connect:${user.id}`, 20, 3600))) return back("busy");

  const mail = p === "microsoft" && req.nextUrl.searchParams.get("mail") === "1";
  const { state, cookie, maxAge } = newState(user.id, p, mail);
  const res = NextResponse.redirect(authUrl(p, redirectUri(req, p), state, { mail }));
  res.cookies.set(STATE_COOKIE, cookie, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/api/connect", maxAge });
  return res;
}
