import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { cacheKey, cleanTeams, cricketSnapshots, teamSnapshot, type FollowedTeam, type TeamSnapshot } from "./sports-feed";

export * from "./sports-feed";

/** The job: every team anyone follows (or one user's). A failed team keeps its last snapshot. */
export async function refreshSports(opts: { userId?: string } = {}): Promise<{ teams: number; succeeded: number; live: number; errors: string[] }> {
  const db = createAdminClient();
  let q = db.from("settings").select("sports_teams");
  if (opts.userId) q = q.eq("user_id", opts.userId);
  const { data } = await q;
  const all = new Map<string, FollowedTeam>();
  for (const row of data ?? []) for (const t of cleanTeams(row.sports_teams)) all.set(cacheKey(t), t);
  const errors: string[] = [];
  let succeeded = 0;
  let live = 0;
  const save = async (key: string, snap: TeamSnapshot) => {
    await db.from("sports_cache").upsert({ key, data: snap, updated_at: new Date().toISOString() });
    succeeded++;
    if (snap.live) live++;
  };
  const cricket = [...all.values()].filter((t) => t.league === "cricket");
  try {
    for (const [key, snap] of await cricketSnapshots(cricket)) await save(key, snap);
  } catch (e) {
    errors.push(`cricket: ${(e as Error).message}`);
  }
  await Promise.all(
    [...all.values()]
      .filter((t) => t.league !== "cricket")
      .map(async (t) => {
        try {
          await save(cacheKey(t), await teamSnapshot(t));
        } catch (e) {
          errors.push(`${cacheKey(t)}: ${(e as Error).message}`);
        }
      }),
  );
  return { teams: all.size, succeeded, live, errors };
}

export async function loadSnapshots(teams: FollowedTeam[]): Promise<TeamSnapshot[]> {
  if (!teams.length) return [];
  const { data } = await createAdminClient().from("sports_cache").select("key, data").in("key", teams.map(cacheKey));
  const byKey = new Map((data ?? []).map((r) => [r.key as string, r.data as TeamSnapshot]));
  return teams.map((t) => byKey.get(cacheKey(t)) ?? { name: t.name, abbr: t.abbr, record: null, live: null, last: null, next: null });
}

/** Is any followed team playing right now (the job then runs every 5 minutes)? */
export async function anyLive(): Promise<boolean> {
  const db = createAdminClient();
  const { data: rows } = await db.from("settings").select("sports_teams").neq("sports_teams", "[]");
  const keys = [...new Set((rows ?? []).flatMap((r) => cleanTeams(r.sports_teams).map(cacheKey)))];
  if (!keys.length) return false;
  const since = new Date(Date.now() - 3 * 3600e3).toISOString(); // a stale "live" row never keeps the fast pace going
  const { data } = await db.from("sports_cache").select("data").in("key", keys).gt("updated_at", since);
  return (data ?? []).some((r) => {
    const live = (r.data as TeamSnapshot)?.live;
    return !!live && !live.paused;
  });
}
