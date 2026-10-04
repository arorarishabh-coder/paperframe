import "server-only";
import { createHash } from "node:crypto";
import { isAllowed } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { mailTasks } from "./ai";
import { accessFor, userTimezoneOf } from "./calendar";
import { configured, ReconnectError } from "./oauth";
import { recentMail } from "./remote-calendars";

/**
 * Email → tasks for My Day (Microsoft 365, opt-in per user). Every 30 minutes: read the last two days
 * of inbox mail (sender, subject, Outlook's short preview; Outlook's "Other" tab skipped), and when the
 * set of messages changed, ask Claude for the reader's to-dos. Only the tasks are stored, never mail.
 */
export const MAIL_EVERY_MIN = 30;
const WINDOW_MS = 2 * 86400e3;

export async function refreshMailTasks(opts: { userId?: string; force?: boolean } = {}) {
  if (!configured("microsoft")) return { users: 0, summarised: 0, errors: [] as string[] };
  const db = createAdminClient();
  let q = db.from("oauth_links").select("user_id, provider, account_email, refresh_token_enc, mail_enabled").eq("provider", "microsoft").eq("mail_enabled", true);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data: links } = await q;
  let summarised = 0;
  const errors: string[] = [];
  for (const link of links ?? []) {
    try {
      const { data: u } = await db.auth.admin.getUserById(link.user_id);
      if (!(await isAllowed(u.user?.email))) continue;
      const tz = await userTimezoneOf(link.user_id);
      const token = await accessFor(link as never);
      const mail = await recentMail(token, new Date(Date.now() - WINDOW_MS));
      const hash = createHash("sha256").update(mail.map((m) => m.id).join("|")).digest("hex");
      const { data: prev } = await db.from("mail_tasks").select("input_hash").eq("user_id", link.user_id).maybeSingle();
      if (prev?.input_hash === hash && !opts.force) continue; // nothing new: no AI call
      const today = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date());
      const when = (iso: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
      const tasks = await mailTasks(
        mail.map((m) => ({ from: m.from, subject: m.subject, preview: m.preview, received: when(m.received), flags: [m.important && 'important="yes"', m.flagged && 'flagged="yes"', m.unread && 'unread="yes"'].filter(Boolean).join(" ") })),
        today,
      );
      // The user may have turned email off or disconnected while the AI was working.
      const { data: still } = await db.from("oauth_links").select("mail_enabled").eq("user_id", link.user_id).eq("provider", "microsoft").maybeSingle();
      if (!still?.mail_enabled) continue;
      const { error } = await db.from("mail_tasks").upsert({ user_id: link.user_id, tasks, input_hash: hash, mail_count: mail.length, summary: null, updated_at: new Date().toISOString() });
      if (error) throw new Error(error.message);
      summarised++;
    } catch (e) {
      if (e instanceof ReconnectError) {
        await db.from("mail_tasks").delete().eq("user_id", link.user_id); // stale tasks would mislead
        await db.from("oauth_links").update({ last_error: e.message }).eq("user_id", link.user_id).eq("provider", "microsoft");
      }
      errors.push(`${link.user_id.slice(0, 8)}: ${(e as Error).message.slice(0, 200)}`);
    }
  }
  return { users: links?.length ?? 0, summarised, errors };
}
