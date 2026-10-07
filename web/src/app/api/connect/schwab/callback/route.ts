import { NextResponse, type NextRequest } from "next/server";
import { isAllowed } from "@/lib/access";
import { appUrl, checkState, redirectUri, STATE_COOKIE } from "@/lib/connect-flow";
import { ReconnectError } from "@/lib/data/oauth";
import { queueRender } from "@/lib/data/queue-render";
import { refreshQuotes } from "@/lib/data/markets";
import { connectSchwab, schwabConfigured, schwabExchange } from "@/lib/data/schwab";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Schwab sends the user back here with ?code&state (or ?error). Never logs codes, tokens or account numbers. */
export async function GET(req: NextRequest) {
  const done = (q: string) => {
    const res = NextResponse.redirect(appUrl(req, `/app/portfolio?schwab=${q}#schwab-h`));
    res.cookies.set(STATE_COOKIE, "", { path: "/api/connect", maxAge: 0 });
    return res;
  };
  if (!schwabConfigured()) return done("not-set-up");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(appUrl(req, "/login?next=/app/portfolio"));
  if (!(await isAllowed(user.email))) return NextResponse.redirect(appUrl(req, "/auth/denied"));

  const q = req.nextUrl.searchParams;
  if (!checkState(req.cookies.get(STATE_COOKIE)?.value, q.get("state"), user.id, "schwab")) return done("expired"); // forged, replayed, another user's, or too old
  if (q.get("error")) return done("cancelled");
  const code = q.get("code");
  if (!code || code.length > 4000) return done("expired");

  try {
    const c = await schwabExchange(code, redirectUri(req, "schwab"));
    const r = await connectSchwab(user.id, c);
    if (!r.synced) return done("connected-later");
    await refreshQuotes({ userId: user.id }).catch(() => {}); // prices for new tickers now, not at the next run
    queueRender(user.id);
    return done("connected");
  } catch (e) {
    if (e instanceof ReconnectError) return done("denied");
    console.error("connect schwab failed:", (e as Error).message);
    return done("failed");
  }
}
