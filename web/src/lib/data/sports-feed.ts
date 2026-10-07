
/**
 * Sports feed (2026-10-07): followed teams' last result, live game and next game, from ESPN's public
 * site feed (no key; unofficial, so every field is read defensively and a failure keeps the last
 * snapshot). Cached per team in sports_cache, shared by everyone who follows that team.
 * Cricket has no per-team schedule there: matches come from the cricket score panel, by team name.
 */
const ESPN = "https://site.api.espn.com/apis/site/v2/sports";

export const LEAGUES = [
  { id: "football/nfl", label: "NFL" },
  { id: "basketball/nba", label: "NBA" },
  { id: "baseball/mlb", label: "MLB" },
  { id: "hockey/nhl", label: "NHL" },
  { id: "football/college-football", label: "College football" },
  { id: "basketball/mens-college-basketball", label: "College basketball" },
  { id: "soccer/eng.1", label: "Premier League" },
  { id: "soccer/usa.1", label: "MLS" },
  { id: "soccer/esp.1", label: "La Liga" },
  { id: "soccer/uefa.champions", label: "Champions League" },
  { id: "cricket", label: "Cricket" },
] as const;
export type LeagueId = (typeof LEAGUES)[number]["id"];
export const isLeague = (v: unknown): v is LeagueId => LEAGUES.some((l) => l.id === v);

/** A followed team as stored in settings.sports_teams. Cricket teams have no id (matched by name). */
export type FollowedTeam = { league: LeagueId; id?: string; name: string; abbr: string };

type Game = { opp: string; home: boolean; when: string };
export type TeamSnapshot = {
  name: string;
  abbr: string;
  record: string | null;
  live: (Game & { us: string; them: string; detail: string; paused: boolean }) | null; // paused: e.g. a Test match at stumps (no 5-minute refresh)
  last: (Game & { us: string; them: string; result: "W" | "L" | "T" | "" }) | null;
  next: (Game & { tv: string | null }) | null;
};

export const cacheKey = (t: FollowedTeam) => (t.league === "cricket" ? `cricket/${t.name}` : `${t.league}/${t.id}`);

async function getJson(url: string) {
  const res = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000), cache: "no-store" });
  if (!res.ok) throw new Error(`espn: HTTP ${res.status}`);
  return res.json();
}

type Obj = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const isTrue = (v: unknown) => v === true || v === "true";
const scoreOf = (c: Obj) => {
  const s = c.score;
  return str(s && typeof s === "object" ? (s as Obj).displayValue : s);
};

/** The teams of a league for the Settings picker. */
export async function leagueTeams(league: LeagueId): Promise<{ id: string; name: string; abbr: string }[]> {
  if (league === "cricket") return [];
  const body = (await getJson(`${ESPN}/${league}/teams?limit=1000`)) as Obj;
  const teams = (((body.sports as Obj[])?.[0]?.leagues as Obj[])?.[0]?.teams as Obj[]) ?? [];
  return teams
    .map((t) => (t.team ?? {}) as Obj)
    .map((t) => ({ id: str(t.id), name: str(t.displayName), abbr: str(t.abbreviation) }))
    .filter((t) => t.id && t.name)
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** One ESPN event from this team's side. */
function fromEvent(ev: Obj, teamId: string) {
  const comp = ((ev.competitions as Obj[]) ?? [])[0] ?? {};
  const cs = ((comp.competitors as Obj[]) ?? []) as Obj[];
  const us = cs.find((c) => str((c.team as Obj)?.id) === teamId || str(c.id) === teamId);
  const them = cs.find((c) => c !== us);
  if (!us || !them) return null;
  const type = (((comp.status as Obj) ?? (ev.status as Obj))?.type ?? {}) as Obj;
  const tv = (((comp.broadcasts as Obj[]) ?? [])[0]?.media as Obj)?.shortName ?? (((comp.broadcasts as Obj[]) ?? [])[0]?.names as string[])?.[0];
  return {
    state: str(type.state), // pre | in | post
    completed: isTrue(type.completed), // postponed/canceled games are "post" but not completed
    detail: str(type.shortDetail),
    when: str(ev.date),
    opp: str((them.team as Obj)?.abbreviation) || str((them.team as Obj)?.shortDisplayName),
    home: str(us.homeAway) === "home",
    us: scoreOf(us),
    them: scoreOf(them),
    winner: isTrue(us.winner) ? "W" : isTrue(them.winner) ? "L" : "",
    tv: tv ? str(tv) : null,
  };
}

export async function teamSnapshot(t: FollowedTeam): Promise<TeamSnapshot> {
  const [sched, team] = await Promise.all([getJson(`${ESPN}/${t.league}/teams/${t.id}/schedule`), getJson(`${ESPN}/${t.league}/teams/${t.id}`).catch(() => null)]);
  const events = (((sched as Obj).events as Obj[]) ?? []).map((e) => fromEvent(e, t.id!)).filter((e): e is NonNullable<ReturnType<typeof fromEvent>> => !!e);
  events.sort((a, b) => a.when.localeCompare(b.when));
  let live = events.find((e) => e.state === "in");
  let last = [...events].reverse().find((e) => e.state === "post" && e.completed);
  if (!last) {
    // After the regular season ESPN serves the postseason (often empty for a team): fall back to it.
    const reg = (await getJson(`${ESPN}/${t.league}/teams/${t.id}/schedule?seasontype=2`).catch(() => null)) as Obj | null;
    const regEvents = ((reg?.events as Obj[]) ?? []).map((e) => fromEvent(e, t.id!)).filter((e): e is NonNullable<ReturnType<typeof fromEvent>> => !!e);
    last = regEvents.sort((a, b) => a.when.localeCompare(b.when)).reverse().find((e) => e.state === "post" && e.completed);
  }
  let next = events.find((e) => e.state === "pre" && new Date(e.when).getTime() > Date.now() - 6 * 3600e3); // a delayed start is still "next"
  const tm = ((team as Obj | null)?.team ?? {}) as Obj;
  const ne = ((tm.nextEvent as Obj[]) ?? [])[0];
  const nev = ne ? fromEvent(ne, t.id!) : null;
  // Soccer's /schedule lists results only: a live match or the next fixture comes as the team's next event.
  if (!live && nev?.state === "in") live = nev;
  if (!next && nev?.state === "pre") next = nev;
  const record = str(((((tm.record as Obj)?.items as Obj[]) ?? [])[0])?.summary) || null;
  // A draw only when nobody is marked the winner (a shoot-out win has equal scores but a winner).
  const tied = (e: { us: string; them: string; winner: string }) => !e.winner && e.us !== "" && e.us === e.them;
  return {
    name: t.name,
    abbr: t.abbr,
    record,
    live: live ? { opp: live.opp, home: live.home, when: live.when, us: live.us, them: live.them, detail: live.detail, paused: false } : null,
    last: last ? { opp: last.opp, home: last.home, when: last.when, us: last.us, them: last.them, result: tied(last) ? "T" : (last.winner as "W" | "L" | "") } : null,
    next: next ? { opp: next.opp, home: next.home, when: next.when, tv: next.tv } : null,
  };
}

/** Cricket by team name, from every current series in ESPN's cricket score panel. */
export async function cricketSnapshots(teams: FollowedTeam[]): Promise<Map<string, TeamSnapshot>> {
  const out = new Map<string, TeamSnapshot>();
  if (!teams.length) return out;
  const body = (await getJson(`${ESPN}/cricket/scorepanel`)) as Obj;
  const events = ((body.scores as Obj[]) ?? []).flatMap((s) => (s.events as Obj[]) ?? []);
  for (const t of teams) {
    const mine = events
      .map((ev) => {
        const comp = ((ev.competitions as Obj[]) ?? [])[0] ?? {};
        const cs = ((comp.competitors as Obj[]) ?? []) as Obj[];
        const name = (c: Obj) => str((c.team as Obj)?.displayName || (c.team as Obj)?.name);
        const us = cs.find((c) => name(c).toLowerCase() === t.name.toLowerCase());
        const them = cs.find((c) => c !== us);
        if (!us || !them) return null;
        const type = ((comp.status as Obj)?.type ?? (ev.status as Obj)?.type ?? {}) as Obj;
        return {
          state: str(type.state),
          detail: str((comp.status as Obj)?.summary ?? type.shortDetail ?? type.description),
          when: str(ev.date),
          opp: str((them.team as Obj)?.abbreviation) || name(them),
          home: str(us.homeAway) === "home",
          us: scoreOf(us),
          them: scoreOf(them),
          winner: isTrue(us.winner) ? "W" : isTrue(them.winner) ? "L" : "",
          completed: isTrue(type.completed) || str(type.state) === "post",
        };
      })
      .filter((e): e is NonNullable<typeof e> => !!e)
      .sort((a, b) => a.when.localeCompare(b.when));
    const live = mine.find((e) => e.state === "in");
    const last = [...mine].reverse().find((e) => e.state === "post" && e.completed);
    const next = mine.find((e) => e.state === "pre");
    const paused = !!live && /stumps|tea|lunch|innings break|rain|delayed/i.test(live.detail);
    out.set(cacheKey(t), {
      name: t.name,
      abbr: t.abbr,
      record: null,
      live: live ? { opp: live.opp, home: live.home, when: live.when, us: live.us, them: live.them, detail: live.detail, paused } : null,
      last: last ? { opp: last.opp, home: last.home, when: last.when, us: last.us, them: last.them, result: last.winner as "W" | "L" | "" } : null,
      next: next ? { opp: next.opp, home: next.home, when: next.when, tv: null } : null,
    });
  }
  return out;
}

export function cleanTeams(raw: unknown): FollowedTeam[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((t): t is Obj => !!t && typeof t === "object")
    .filter((t) => isLeague(t.league) && typeof t.name === "string" && t.name.trim() && (t.league === "cricket" || (typeof t.id === "string" && /^\d{1,8}$/.test(t.id))))
    .slice(0, 6)
    .map((t) => ({ league: t.league as LeagueId, ...(t.league === "cricket" ? {} : { id: t.id as string }), name: (t.name as string).trim().slice(0, 40), abbr: str(t.abbr).trim().slice(0, 6) || (t.name as string).slice(0, 3).toUpperCase() }));
}

