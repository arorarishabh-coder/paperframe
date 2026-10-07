import { NextResponse, type NextRequest } from "next/server";
import { isAllowed } from "@/lib/access";
import { appUrl, newState, redirectUri, STATE_COOKIE } from "@/lib/connect-flow";
import { schwabAuthUrl, schwabConfigured } from "@/lib/data/schwab";
import { allow } from "@/lib/device/rate-limit";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** GET /api/connect/schwab/start → Schwab's sign-in page (read-only holdings). */
export async function GET(req: NextRequest) {
  const back = (q: string) => NextResponse.redirect(appUrl(req, `/app/portfolio?schwab=${q}#schwab-h`));
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(appUrl(req, "/login?next=/app/portfolio"));
  if (!(await isAllowed(user.email))) return NextResponse.redirect(appUrl(req, "/auth/denied"));
  if (!schwabConfigured()) return back("not-set-up");
  if (!(await allow(`connect:${user.id}`, 20, 3600))) return back("busy");

  const { state, cookie, maxAge } = newState(user.id, "schwab", false);
  const res = NextResponse.redirect(schwabAuthUrl(redirectUri(req, "schwab"), state));
  res.cookies.set(STATE_COOKIE, cookie, { httpOnly: true, secure: req.nextUrl.protocol === "https:", sameSite: "lax", path: "/api/connect", maxAge });
  return res;
}
