import { NextResponse, type NextRequest } from "next/server";
import { isAllowed } from "@/lib/access";
import { appUrl, checkState, providerOf, redirectUri, STATE_COOKIE } from "@/lib/connect-flow";
import { connectAccount } from "@/lib/data/calendar";
import { refreshMailTasks } from "@/lib/data/mail-tasks";
import { configured, exchangeCode, ReconnectError } from "@/lib/data/oauth";
import { queueRender } from "@/lib/data/queue-render";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The provider sends the user back here with ?code&state (or ?error). Never logs codes or tokens. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const p = providerOf((await params).provider);
  const done = (q: string) => {
    const res = NextResponse.redirect(appUrl(req, `/app/settings?connect=${q}#connected-h`));
    res.cookies.set(STATE_COOKIE, "", { path: "/api/connect", maxAge: 0 });
    return res;
  };
  if (!p || !configured(p)) return done("unknown");
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(appUrl(req, "/login?next=/app/settings"));
  if (!(await isAllowed(user.email))) return NextResponse.redirect(appUrl(req, "/auth/denied"));

  const q = req.nextUrl.searchParams;
  const ok = checkState(req.cookies.get(STATE_COOKIE)?.value, q.get("state"), user.id, p);
  if (!ok) return done("expired"); // forged, replayed, another user's, or too old
  if (q.get("error")) return done(`${p}-cancelled`);
  const code = q.get("code");
  if (!code || code.length > 4000) return done("expired");

  try {
    const c = await exchangeCode(p, code, redirectUri(req, p), ok.mail);
    await connectAccount(user.id, p, { ...c, wantMail: ok.mail });
    if (p === "microsoft" && c.mail && ok.mail) await refreshMailTasks({ userId: user.id, force: true });
    queueRender(user.id);
    return done(`${p}-connected`);
  } catch (e) {
    if (e instanceof ReconnectError) return done(`${p}-denied`);
    console.error(`connect ${p} failed:`, (e as Error).message);
    return done(`${p}-failed`);
  }
}
