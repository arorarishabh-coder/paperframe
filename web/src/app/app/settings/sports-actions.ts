"use server";

import { revalidatePath } from "next/cache";
import { attempt, requireUser, UserError } from "@/lib/auth";
import { queueRender } from "@/lib/data/queue-render";
import { cleanTeams, isLeague, leagueTeams, refreshSports } from "@/lib/data/sports";
import { allow } from "@/lib/device/rate-limit";

/** A league's teams for the picker (from ESPN; cricket has none: typed by name). */
export async function teamsFor(league: unknown) {
  return attempt(async () => {
    if (!isLeague(league)) throw new UserError("Pick a league.");
    const { user } = await requireUser();
    if (!(await allow(`sports-teams:${user.id}`, 60, 3600))) throw new UserError("Lots of lookups just now. Try again in a little while.");
    try {
      return await leagueTeams(league);
    } catch {
      throw new UserError("Couldn't load that league's teams. Try again in a minute.");
    }
  });
}

/** Save the followed teams (up to 6) and fetch their scores at once. */
export async function saveSportsTeams(input: unknown) {
  return attempt(async () => {
    const teams = cleanTeams(input);
    if (Array.isArray(input) && input.length > 6) throw new UserError("Up to 6 teams.");
    const { supabase, user } = await requireUser();
    const { error } = await supabase.from("settings").update({ sports_teams: teams }).eq("user_id", user.id);
    if (error) throw new Error(error.message);
    await refreshSports({ userId: user.id }).catch(() => {}); // scores now, not at the next run
    queueRender(user.id);
    revalidatePath("/app/settings");
    return { count: teams.length };
  });
}
