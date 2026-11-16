"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";
import { cleanNoteText } from "@/lib/notes-text";
import { addDays, addedOn, listMeds, MAX_MEDS, MAX_PEOPLE, scheduledOn, SLOTS, type Slot } from "@/lib/meds";
import { localParts } from "@/lib/routines";
import { ensureSettings } from "@/lib/settings";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const checkId = (id: unknown) => {
  if (typeof id !== "string" || !UUID.test(id)) throw new UserError("Unknown medicine.");
  return id;
};

export type MedInput = { person: string; name: string; dose: string; note: string; slots: string[]; days: number[] };

/** Add (id null) or change a medicine. The frame shows it from its next daily check-in. */
export async function saveMed(id: unknown, input: MedInput) {
  return attempt(async () => {
    const mid = id == null ? null : checkId(id);
    const person = cleanNoteText(input?.person, 24);
    if (!person) throw new UserError("Who takes it? Add a name, like Dad or Ava.");
    const name = cleanNoteText(input?.name, 40);
    if (!name) throw new UserError("Add the medicine or vitamin name.");
    const dose = cleanNoteText(input?.dose, 30) || null;
    const note = cleanNoteText(input?.note, 40) || null;
    const slots = SLOTS.filter((s) => Array.isArray(input?.slots) && input.slots.includes(s));
    if (!slots.length) throw new UserError("Pick at least one time of day.");
    const days = [...new Set((Array.isArray(input?.days) ? input.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
    if (!days.length) throw new UserError("Pick at least one day.");
    const { supabase, user } = await requireUser();
    const have = await listMeds(user.id);
    if (!mid && have.length >= MAX_MEDS) throw new UserError(`Up to ${MAX_MEDS} medicines.`);
    const people = new Set(have.filter((m) => m.id !== mid).map((m) => m.person.toLowerCase()));
    if (!people.has(person.toLowerCase()) && people.size >= MAX_PEOPLE) throw new UserError(`Up to ${MAX_PEOPLE} people.`);
    // Same person, same spelling as before (so "dad" and "Dad" are one row on the frame).
    const same = have.find((m) => m.id !== mid && m.person.toLowerCase() === person.toLowerCase());
    const row = { person: same ? same.person : person, name, dose, note, slots, days };
    const { data, error } = mid
      ? await supabase.from("meds").update(row).eq("id", mid).select("id")
      : await supabase.from("meds").insert({ ...row, user_id: user.id, position: have.length }).select("id");
    if (error || !data?.length) throw new UserError("Couldn't save that medicine.");
    queueRender(user.id);
    revalidatePath("/app/meds");
  });
}

export async function deleteMed(id: unknown) {
  return attempt(async () => {
    const mid = checkId(id);
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("meds").delete().eq("id", mid);
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/meds");
  });
}

/**
 * Set one dose as taken or not for a given local day, which must be today or yesterday (late ticks
 * count). The screen sends the day it shows, so a tap after midnight can't land on the wrong day,
 * and the wanted state, so double taps or a retried request can't flip it back.
 */
export async function setDose(id: unknown, slot: unknown, day: unknown, taken: unknown) {
  return attempt(async () => {
    const mid = checkId(id);
    if (!(SLOTS as readonly string[]).includes(slot as string)) throw new UserError("Unknown time of day.");
    if (typeof taken !== "boolean") throw new UserError("Tick or untick.");
    if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new UserError("Unknown day.");
    const { supabase, user } = await requireUser();
    const settings = await ensureSettings(user.id);
    const today = localParts(settings.timezone).date;
    if (day !== today && day !== addDays(today, -1)) throw new UserError("The day has changed: reload the page to tick today’s doses.");
    const med = (await listMeds(user.id)).find((m) => m.id === mid);
    if (!med || !med.slots.includes(slot as Slot) || !scheduledOn(med, day) || addedOn(med, settings.timezone) > day) throw new UserError("That dose isn't on the plan for that day.");
    if (!taken) {
      const { error } = await supabase.from("med_doses").delete().eq("med_id", mid).eq("day", day).eq("slot", slot);
      if (error) throw new Error(error.message);
      return { taken: false };
    }
    const { error } = await supabase.from("med_doses").upsert({ user_id: user.id, med_id: mid, day, slot }, { onConflict: "med_id,day,slot", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    return { taken: true };
  });
}
