"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { allow } from "@/lib/device/rate-limit";
import { captionPending } from "@/lib/data/captions";
import { queueRender } from "@/lib/data/queue-render";
import { refreshQuotes } from "@/lib/data/markets";
import { refreshAllWeather } from "@/lib/data/weather";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** PRD §5 "force refresh": new forecast + a fresh AI outlook and brief for this user's city. */
export async function refreshMyWeather() {
  return attempt(async () => {
    const { user } = await requireUser();
    if (!(await allow(`weather:${user.id}`, 2, 10 * 60))) throw new UserError("Weather was just refreshed. Try again in a few minutes.");
    const r = await refreshAllWeather({ userId: user.id, force: true });
    if (!r.refreshed) throw new UserError(r.errors.length ? "Couldn't reach the weather service. Try again shortly." : "Set your city in Settings first.");
    queueRender(user.id);
    revalidatePath("/app");
  });
}

/** PRD §7 "on-demand": fresh prices for this user's holdings. */
export async function refreshMyPrices() {
  return attempt(async () => {
    const { user } = await requireUser();
    if (!(await allow(`quotes:${user.id}`, 3, 10 * 60))) throw new UserError("Prices were just refreshed. Try again in a few minutes.");
    const r = await refreshQuotes({ userId: user.id });
    if (!r.succeeded) throw new UserError("Couldn't reach the price services. Try again shortly.");
    queueRender(user.id);
    revalidatePath("/app/portfolio");
    return { failed: r.errors.length };
  });
}

/** PRD §9 "regenerate caption": ask Claude again (never a caption this user already had). */
export async function regenerateCaption(photoId: unknown) {
  return attempt(async () => {
    if (typeof photoId !== "string" || !UUID.test(photoId)) throw new UserError("Invalid photo.");
    const { supabase, user } = await requireUser();
    if (!(await allow(`caption:${user.id}`, 10, 10 * 60))) throw new UserError("That's a lot of new captions. Try again in a few minutes.");
    const { data: p } = await supabase.from("photos").select("caption_locked").eq("id", photoId).maybeSingle();
    if (!p) throw new UserError("Photo not found.");
    if (p.caption_locked) throw new UserError("This caption is kept. Untick “Keep this caption” to get a new one.");
    await supabase.from("photos").update({ caption: null, caption_id: null, caption_attempts: 0, caption_error: null }).eq("id", photoId);
    const r = await captionPending(1, photoId, user.id);
    if (!r.captioned) throw new UserError("Couldn't write a new caption right now. Try again shortly.");
    queueRender(user.id);
    revalidatePath("/app/photos");
  });
}
