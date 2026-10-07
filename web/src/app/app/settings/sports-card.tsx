"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { LEAGUES, type FollowedTeam, type LeagueId } from "@/lib/data/sports-feed";
import { saveSportsTeams, teamsFor } from "./sports-actions";
import ui from "../ui.module.css";

const CRICKET = ["India", "Australia", "England", "Pakistan", "South Africa", "New Zealand", "Sri Lanka", "West Indies", "Bangladesh", "Afghanistan", "Mumbai Indians", "Chennai Super Kings", "Royal Challengers Bengaluru", "Kolkata Knight Riders", "Delhi Capitals", "Rajasthan Royals", "Sunrisers Hyderabad", "Punjab Kings", "Gujarat Titans", "Lucknow Super Giants"];
const leagueLabel = (id: LeagueId) => LEAGUES.find((l) => l.id === id)?.label ?? id;

/** Sports: follow up to 6 teams; the frame's Sports page shows their scores and next games. */
export function SportsCard({ initial }: { initial: FollowedTeam[] }) {
  const [teams, setTeams] = useState<FollowedTeam[]>(initial);
  const [league, setLeague] = useState<LeagueId>("football/nfl");
  const [options, setOptions] = useState<{ id: string; name: string; abbr: string }[] | null>(null);
  const [pick, setPick] = useState("");
  const [cricket, setCricket] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  const wanted = useRef<LeagueId>(league);
  const load = (l: LeagueId) => {
    setLeague(l);
    wanted.current = l;
    setOptions(null);
    setPick("");
    if (l === "cricket") return;
    start(async () => {
      const r = await teamsFor(l);
      if (wanted.current !== l) return; // the league changed meanwhile: ignore this answer
      if (r.error) {
        setMsg({ error: r.error });
        setOptions([]);
      } else setOptions(r.data ?? []);
    });
  };
  useEffect(() => {
    load("football/nfl"); // the default league's teams, ready when the card opens
  }, []);
  const add = () => {
    if (teams.length >= 6) return setMsg({ error: "Up to 6 teams." });
    let t: FollowedTeam | null = null;
    if (league === "cricket") {
      const name = cricket.trim();
      if (name) t = { league, name, abbr: name.split(/\s+/).length > 1 ? name.split(/\s+/).map((w) => w[0]).join("").slice(0, 4).toUpperCase() : name.slice(0, 3).toUpperCase() };
    } else {
      const o = options?.find((x) => x.id === pick);
      if (o) t = { league, id: o.id, name: o.name, abbr: o.abbr };
    }
    if (!t) return;
    if (teams.some((x) => x.league === t!.league && (x.id ?? x.name) === (t!.id ?? t!.name))) return setMsg({ error: "Already following that team." });
    setTeams([...teams, t]);
    setCricket("");
    setPick("");
    setMsg(null);
  };
  const save = (next: FollowedTeam[]) =>
    start(async () => {
      const r = await saveSportsTeams(next);
      setMsg(r.error ? { error: r.error } : { ok: next.length ? "Saved. Scores are on the way to the frame." : "Saved. The Sports page is off the frame." });
    });

  return (
    <section className={ui.card} aria-labelledby="sports-h">
      <h2 className={ui.cardTitle} id="sports-h">
        Sports
      </h2>
      <p className={ui.help}>Follow up to 6 teams. The frame&apos;s Sports page shows each one&apos;s last result, a live score while they play, and the next game. Scores come from ESPN.</p>
      {teams.length ? (
        <ul className={ui.list} aria-label="Followed teams">
          {teams.map((t, i) => (
            <li key={`${t.league}-${t.id ?? t.name}`} className={ui.listRow}>
              <strong style={{ fontWeight: 500, minWidth: 48 }}>{t.abbr}</strong>
              <span className={ui.grow}>{t.name}</span>
              <span className={ui.fine}>{leagueLabel(t.league)}</span>
              <button type="button" className={ui.btnSmall} onClick={() => setTeams(teams.filter((_, j) => j !== i))} aria-label={`Stop following ${t.name}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className={ui.grid2}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>League</span>
          <select className={ui.select} value={league} onChange={(e) => load(e.target.value as LeagueId)}>
            {LEAGUES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        {league === "cricket" ? (
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Team (as ESPN names it)</span>
            <input className={ui.input} list="cricket-teams" value={cricket} onChange={(e) => setCricket(e.target.value)} placeholder="e.g. India or Mumbai Indians" maxLength={40} />
            <datalist id="cricket-teams">
              {CRICKET.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        ) : (
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Team</span>
            <select className={ui.select} value={pick} onChange={(e) => setPick(e.target.value)} disabled={options === null}>
              <option value="">{options === null ? (pending ? "Loading teams…" : "Pick a league first") : options.length ? "Pick a team" : "No teams found"}</option>
              {(options ?? []).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className={ui.row}>
        <button type="button" className={ui.btnGhost} onClick={add} disabled={league === "cricket" ? !cricket.trim() : !pick}>
          Add team
        </button>
        <button type="button" className={ui.btn} onClick={() => save(teams)} disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </button>
        {msg?.ok ? (
          <span className={ui.ok} role="status">
            {msg.ok}
          </span>
        ) : null}
        {msg?.error ? (
          <span className={ui.error} role="alert">
            {msg.error}
          </span>
        ) : null}
      </div>
    </section>
  );
}
