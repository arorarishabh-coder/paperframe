"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { BudgetError, driveTime, MAX_PLACES, RouteError, routesConfigured } from "@/lib/data/commute";
import { queueRender } from "@/lib/data/queue-render";
import { createAdminClient } from "@/lib/supabase/admin";
import { cleanNoteText } from "@/lib/notes-text";

export type PlaceInput = { label: string; address: string };

/**
 * Save the user's home + saved places, changing only what changed. With Google Maps connected, new or
 * changed addresses are checked (one lookup each, counted against the monthly cap) and those first
 * drive times go straight to the frame; unchanged ones keep theirs.
 */
export async function savePlaces(input: { home: PlaceInput; places: PlaceInput[] }) {
  return attempt(async () => {
    const tidy = (p: PlaceInput | undefined, fallback: string) => ({ label: cleanNoteText(p?.label, 20) || fallback, address: cleanNoteText(p?.address, 200) });
    const home = tidy(input?.home, "Home");
    const places = (Array.isArray(input?.places) ? input.places : []).map((p, i) => tidy(p, `Place ${i + 1}`)).filter((p) => p.address);
    if (places.length > MAX_PLACES) throw new UserError(`Up to ${MAX_PLACES} places.`);
    if (places.length && home.address.length < 3) throw new UserError("Add your home address first: drive times start from there.");
    if ([home, ...places].some((p) => p.address && p.address.length < 3)) throw new UserError("Addresses need at least a street or place name.");

    const { supabase, user } = await requireUser();
    const db = createAdminClient();
    const { data: existing } = await supabase.from("places").select("id, kind, label, address, position").order("position");
    const oldHome = (existing ?? []).find((r) => r.kind === "home");
    const oldPlaces = (existing ?? []).filter((r) => r.kind === "place");
    const homeChanged = oldHome?.address !== home.address;

    // Only new or changed routes cost a lookup (an unchanged home + address keeps its time).
    const toCheck = places.map((p) => homeChanged || !oldPlaces.some((o) => o.address === p.address));
    const checked = new Map<number, Awaited<ReturnType<typeof driveTime>>>();
    if (routesConfigured()) {
      for (const [i, p] of places.entries()) {
        if (!toCheck[i]) continue;
        try {
          checked.set(i, await driveTime(home.address, p.address));
        } catch (e) {
          if (e instanceof RouteError) throw new UserError(`${p.label}: ${e.message}`);
          if (e instanceof BudgetError) break; // save anyway; times resume next month
          throw e;
        }
      }
    }

    // Home: update in place (one per user).
    if (home.address) {
      const { error } = oldHome
        ? await supabase.from("places").update({ label: home.label, address: home.address }).eq("id", oldHome.id)
        : await supabase.from("places").insert({ user_id: user.id, kind: "home", label: home.label, address: home.address, position: 0 });
      if (error) throw new Error(error.message);
    } else if (oldHome) {
      await supabase.from("places").delete().eq("id", oldHome.id);
    }
    // Places: reuse a row with the same address (keeps its drive time), add new ones, remove the rest.
    const kept = new Set<string>();
    const now = new Date().toISOString();
    for (const [i, p] of places.entries()) {
      const same = oldPlaces.find((o) => o.address === p.address && !kept.has(o.id));
      let id: string;
      if (same) {
        const { error } = await supabase.from("places").update({ label: p.label, position: i + 1 }).eq("id", same.id);
        if (error) throw new Error(error.message);
        id = same.id;
      } else {
        const { data, error } = await supabase.from("places").insert({ user_id: user.id, kind: "place", label: p.label, address: p.address, position: i + 1 }).select("id").single();
        if (error || !data) throw new Error(error?.message ?? "insert failed");
        id = data.id;
      }
      kept.add(id);
      const t = checked.get(i);
      if (t) {
        const { error } = await db.from("commute_times").upsert({ place_id: id, user_id: user.id, minutes: t.minutes, typical_minutes: t.typical, distance_m: t.distanceM, via: t.via, error: null, fetched_at: now });
        if (error) throw new Error(error.message);
      } else if (homeChanged) {
        await db.from("commute_times").delete().eq("place_id", id); // a time from the old home is wrong now
      }
    }
    const gone = oldPlaces.filter((o) => !kept.has(o.id)).map((o) => o.id);
    if (gone.length) {
      const { error } = await supabase.from("places").delete().in("id", gone);
      if (error) throw new Error(error.message);
    }
    queueRender(user.id);
    revalidatePath("/app/settings");
    return { connected: routesConfigured(), checked: checked.size };
  });
}
