import "server-only";
import { isAllowed } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { configured, PROVIDERS, decryptToken, encryptToken, ReconnectError, refreshAccess, revoke, type Provider } from "./oauth";
import { fetchEvents, GoneError, listCalendars, type CalEvent, type RemoteCalendar } from "./remote-calendars";

export type { CalEvent };

/**
 * Calendars from connected Google / Microsoft 365 accounts (sign-in, read-only). Each calendar the
 * user switches on is a `calendar_feeds` row (kind = provider, remote_id = the provider's id), and
 * its events are refreshed every 15 minutes into `calendar_events`. Tokens never leave the server.
 */
export const MAX_CALENDARS = 10; // per provider
export const CALENDAR_EVERY_MIN = 15;
const WINDOW_BACK_MS = 86400e3;
const WINDOW_AHEAD_MS = 14 * 86400e3;

type Link = { user_id: string; provider: Provider; account_email: string; refresh_token_enc: string; mail_enabled: boolean };

/** "Main St Dental, 123 Main St, Coppell, TX 75019, USA" → "Main St Dental": one short line on the frame. */
export function shortLocation(loc: string | null): string | null {
  const first = loc?.split(/[\n,]/)[0].trim();
  return first ? first.slice(0, 60) : null;
}

export async function getLink(userId: string, provider: Provider): Promise<Link | null> {
  const { data } = await createAdminClient().from("oauth_links").select("user_id, provider, account_email, refresh_token_enc, mail_enabled").eq("user_id", userId).eq("provider", provider).maybeSingle();
  return (data as Link | null) ?? null;
}

/** An access token for a link; stores a rotated refresh token, and records a lost connection. */
export async function accessFor(link: Link): Promise<string> {
  const db = createAdminClient();
  try {
    let plain: string;
    try {
      plain = decryptToken(link.refresh_token_enc);
    } catch {
      throw new ReconnectError("Connect again to keep this account on the frame."); // e.g. CALENDAR_TOKEN_KEY changed
    }
    const { accessToken, newRefreshToken } = await refreshAccess(link.provider, plain);
    if (newRefreshToken) {
      // Only replace the token we used: a reconnect that happened meanwhile wins.
      const prev = link.refresh_token_enc;
      link.refresh_token_enc = encryptToken(newRefreshToken);
      await db.from("oauth_links").update({ refresh_token_enc: link.refresh_token_enc }).eq("user_id", link.user_id).eq("provider", link.provider).eq("refresh_token_enc", prev);
    }
    return accessToken;
  } catch (e) {
    if (e instanceof ReconnectError) await db.from("oauth_links").update({ last_error: e.message }).eq("user_id", link.user_id).eq("provider", link.provider);
    throw e;
  }
}

/**
 * Store one feed's events and its status. New rows go in first and the old ones (lower ids) are
 * removed after, so a failed insert leaves the previous events in place instead of an empty calendar.
 */
export async function saveFeedEvents(feed: { id: string; user_id: string }, events: CalEvent[]) {
  const db = createAdminClient();
  const { data: last } = await db.from("calendar_events").select("id").eq("feed_id", feed.id).order("id", { ascending: false }).limit(1).maybeSingle();
  if (events.length) {
    const { error } = await db.from("calendar_events").insert(
      events.map((e) => ({ feed_id: feed.id, user_id: feed.user_id, title: e.title.slice(0, 200), location: shortLocation(e.location), start_at: e.start.toISOString(), end_at: e.end?.toISOString() ?? null, all_day: e.allDay, day: e.day })),
    );
    if (error) throw new Error(error.message);
  }
  if (last) {
    const { error: del } = await db.from("calendar_events").delete().eq("feed_id", feed.id).lte("id", last.id);
    if (del) throw new Error(del.message);
  }
  await db.from("calendar_feeds").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("id", feed.id);
}

/** Refresh every switched-on calendar of one connection. Returns how many feeds succeeded. */
export async function syncLink(link: Link, token?: string) {
  const db = createAdminClient();
  const access = token ?? (await accessFor(link));
  const { data: feeds } = await db.from("calendar_feeds").select("id, user_id, remote_id").eq("user_id", link.user_id).eq("kind", link.provider);
  const now = Date.now();
  let ok = 0;
  const errors: string[] = [];
  for (const f of feeds ?? []) {
    try {
      await saveFeedEvents(f, await fetchEvents(link.provider, access, f.remote_id as string, new Date(now - WINDOW_BACK_MS), new Date(now + WINDOW_AHEAD_MS)));
      ok++;
    } catch (e) {
      if (e instanceof ReconnectError) throw e;
      if (e instanceof GoneError) {
        await db.from("calendar_feeds").delete().eq("id", f.id); // deleted or unshared at the provider: its events leave the frame
        continue;
      }
      const msg = (e as Error).message.slice(0, 200);
      await db.from("calendar_feeds").update({ last_error: msg }).eq("id", f.id);
      errors.push(`${f.id}: ${msg}`);
    }
  }
  await db.from("oauth_links").update({ last_ok_at: new Date().toISOString(), last_error: null }).eq("user_id", link.user_id).eq("provider", link.provider);
  return { ok, errors };
}

/** After sign-in: save the connection; on a first connect, switch on the main calendar and fetch it. */
export async function connectAccount(userId: string, provider: Provider, c: { refreshToken: string; email: string; mail: boolean; wantMail: boolean }) {
  const db = createAdminClient();
  const before = await getLink(userId, provider);
  const mailOn = provider === "microsoft" && c.mail && (c.wantMail || !!before?.mail_enabled);
  const { error } = await db.from("oauth_links").upsert({
    user_id: userId,
    provider,
    account_email: c.email,
    refresh_token_enc: encryptToken(c.refreshToken),
    mail_enabled: mailOn,
    connected_at: new Date().toISOString(),
    last_error: null,
  });
  if (error) throw new Error(error.message);
  if (provider === "microsoft" && !mailOn) await db.from("mail_tasks").delete().eq("user_id", userId); // no mail access, no old tasks
  const link = (await getLink(userId, provider))!;
  const token = await accessFor(link);
  const { count } = await db.from("calendar_feeds").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", provider);
  if (!count) {
    const main = (await listCalendars(provider, token)).find((x) => x.primary);
    if (main) await setCalendar(userId, provider, main, true);
  }
  await syncLink(link, token);
}

export async function setCalendar(userId: string, provider: Provider, cal: RemoteCalendar, on: boolean) {
  const db = createAdminClient();
  if (!on) {
    await db.from("calendar_feeds").delete().eq("user_id", userId).eq("kind", provider).eq("remote_id", cal.id); // events cascade
    return;
  }
  const { count } = await db.from("calendar_feeds").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("kind", provider);
  if ((count ?? 0) >= MAX_CALENDARS) throw new Error(`Up to ${MAX_CALENDARS} calendars per account.`);
  const { error } = await db.from("calendar_feeds").upsert({ user_id: userId, kind: provider, remote_id: cal.id, label: cal.name.slice(0, 30) || "Calendar" }, { onConflict: "user_id,kind,remote_id", ignoreDuplicates: true });
  if (error) throw new Error(error.message);
}

/** Disconnect: tell the provider (Google), then forget the token, its calendars, events and tasks. */
export async function disconnect(userId: string, provider: Provider) {
  const db = createAdminClient();
  const link = await getLink(userId, provider);
  if (link) {
    try {
      await revoke(provider, decryptToken(link.refresh_token_enc));
    } catch {}
  }
  await db.from("calendar_feeds").delete().eq("user_id", userId).eq("kind", provider);
  if (provider === "microsoft") await db.from("mail_tasks").delete().eq("user_id", userId);
  await db.from("oauth_links").delete().eq("user_id", userId).eq("provider", provider);
}

/** The 15-minute job: every connection of invited users (or just `userId`). One bad connection never stops the rest. */
export async function refreshCalendars(opts: { userId?: string } = {}) {
  const db = createAdminClient();
  // Only the calendar providers: other connections (Schwab) live in the same table.
  let q = db.from("oauth_links").select("user_id, provider, account_email, refresh_token_enc, mail_enabled").in("provider", PROVIDERS);
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data: links } = await q;
  let succeeded = 0;
  const errors: string[] = [];
  const allowed = new Map<string, boolean>();
  for (const l of (links ?? []) as Link[]) {
    if (!configured(l.provider)) continue;
    if (!allowed.has(l.user_id)) {
      const { data: u } = await db.auth.admin.getUserById(l.user_id);
      allowed.set(l.user_id, await isAllowed(u.user?.email));
    }
    if (!allowed.get(l.user_id)) continue;
    try {
      const r = await syncLink(l);
      succeeded += r.ok;
      errors.push(...r.errors);
    } catch (e) {
      if (e instanceof ReconnectError) await db.from("oauth_links").update({ last_error: e.message }).eq("user_id", l.user_id).eq("provider", l.provider);
      errors.push(`${l.user_id.slice(0, 8)}/${l.provider}: ${(e as Error).message.slice(0, 200)}`); // never a token
    }
  }
  return { links: links?.length ?? 0, succeeded, errors };
}

export async function userTimezoneOf(userId: string): Promise<string> {
  const { data } = await createAdminClient().from("settings").select("timezone").eq("user_id", userId).maybeSingle();
  return (data?.timezone as string | undefined) ?? "UTC";
}
