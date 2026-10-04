"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { accessFor, disconnect, getLink, setCalendar, syncLink } from "@/lib/data/calendar";
import { PROVIDERS, ReconnectError, type Provider } from "@/lib/data/oauth";
import { listCalendars } from "@/lib/data/remote-calendars";
import { queueRender } from "@/lib/data/queue-render";
import { createAdminClient } from "@/lib/supabase/admin";

const providerOf = (p: unknown): Provider => {
  if (!(PROVIDERS as unknown[]).includes(p)) throw new UserError("Unknown account.");
  return p as Provider;
};

/** Switch one of the connected account's calendars on or off. The id is checked against the account's own list. */
export async function toggleCalendar(provider: unknown, calId: unknown, on: unknown) {
  return attempt(async () => {
    const p = providerOf(provider);
    if (typeof calId !== "string" || calId.length > 500) throw new UserError("Unknown calendar.");
    const { user } = await requireUser();
    if (on !== true) {
      await setCalendar(user.id, p, { id: calId, name: "", primary: false }, false);
      queueRender(user.id);
      revalidatePath("/app/settings");
      return;
    }
    const link = await getLink(user.id, p);
    if (!link) throw new UserError("Connect the account first.");
    try {
      const token = await accessFor(link);
      const cal = (await listCalendars(p, token)).find((c) => c.id === calId);
      if (!cal) throw new UserError("That calendar isn't in this account any more.");
      await setCalendar(user.id, p, cal, true).catch((e) => {
        throw new UserError((e as Error).message);
      });
      await syncLink(link, token);
    } catch (e) {
      if (e instanceof ReconnectError) throw new UserError(e.message);
      throw e;
    }
    queueRender(user.id);
    revalidatePath("/app/settings");
  });
}

/** Turning email tasks off forgets the tasks at once. (On goes through Microsoft's consent: /api/connect/microsoft/start?mail=1.) */
export async function turnOffMail() {
  return attempt(async () => {
    const { user } = await requireUser();
    const db = createAdminClient();
    await db.from("oauth_links").update({ mail_enabled: false }).eq("user_id", user.id).eq("provider", "microsoft");
    await db.from("mail_tasks").delete().eq("user_id", user.id);
    queueRender(user.id);
    revalidatePath("/app/settings");
  });
}

export async function disconnectAccount(provider: unknown) {
  return attempt(async () => {
    const p = providerOf(provider);
    const { user } = await requireUser();
    await disconnect(user.id, p);
    queueRender(user.id);
    revalidatePath("/app/settings");
  });
}
