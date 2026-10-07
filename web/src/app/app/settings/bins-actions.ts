"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";

export type BinsInput = { trash_day: number | null; recycling_day: number | null; recycling_every: 1 | 2; recycling_anchor: string | null };

const day = (v: unknown) => (v === null ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 6 ? (v as number) : undefined);

/** Trash & recycling days: a small icon beside those days on the Agenda page. */
export async function saveBins(input: BinsInput) {
  return attempt(async () => {
    const trash = day(input?.trash_day);
    const recycling = day(input?.recycling_day);
    if (trash === undefined || recycling === undefined) throw new UserError("Pick a day.");
    const every = input?.recycling_every === 2 ? 2 : 1;
    let anchor: string | null = null;
    if (recycling !== null && every === 2) {
      const a = typeof input.recycling_anchor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(input.recycling_anchor) ? input.recycling_anchor : "";
      const d = a ? new Date(`${a}T12:00:00Z`) : null;
      if (!d || Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== a) throw new UserError("Pick the date of a recycling day (any one), so the frame knows which weeks.");
      if (d.getUTCDay() !== recycling) throw new UserError("That date isn't a recycling day: pick a date that falls on the recycling day.");
      anchor = a;
    }
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("settings").update({ trash_day: trash, recycling_day: recycling, recycling_every: every, recycling_anchor: anchor }).eq("user_id", user.id);
    if (error) throw new Error(error.message);
    queueRender(user.id);
    revalidatePath("/app/settings");
  });
}
