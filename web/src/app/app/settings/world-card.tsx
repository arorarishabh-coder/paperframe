"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { findPlaces, type Place as Found } from "./actions";
import { saveWorldClocks } from "./world-actions";
import ui from "../ui.module.css";

type Place = { label: string; tz: string; where?: string };
const MAX = 6;

function valid(tz: string) {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function nowIn(tz: string) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date());
  } catch {
    return "";
  }
}

/** One place: search a city or country (the same search as the weather city), pick a match. */
function PlaceRow({ i, place, count, onChange, onMove, onRemove }: { i: number; place: Place; count: number; onChange: (p: Place) => void; onMove: (d: number) => void; onRemove: () => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Found[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    timer.current = setTimeout(async () => {
      setSearching(true);
      const r = await findPlaces(q);
      setSearching(false);
      if (r.error) return setError(r.error);
      setError(null);
      setResults((r.data ?? []).filter((x) => x.timezone));
    }, 300);
  }, [query]);

  return (
    <div style={{ display: "grid", gap: 6 }}>
      <div className={ui.grid2}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>{`Place ${i + 1}: city or country`}</span>
          <input className={ui.input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder={place.tz ? "Search to change it" : "e.g. Mumbai, Delhi, Sweden"} autoComplete="off" spellCheck={false} />
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>{`Place ${i + 1} name on the frame`}</span>
          <input className={ui.input} value={place.label} maxLength={30} onChange={(e) => onChange({ ...place, label: e.target.value })} placeholder="e.g. Mom & Dad" />
        </label>
      </div>
      {results.length ? (
        <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 4 }} aria-label={`Matches for place ${i + 1}`}>
          {results.map((r) => (
            <li key={`${r.label}-${r.lat}-${r.lon}`}>
              <button
                type="button"
                className={ui.btnSmall}
                style={{ width: "100%", textAlign: "left", minHeight: 40 }}
                onClick={() => {
                  onChange({ label: place.label && place.label !== place.where?.split(",")[0] ? place.label : r.label.split(",")[0], tz: r.timezone!, where: r.label });
                  setQuery("");
                  setResults([]);
                }}
              >
                {`${r.label} · ${nowIn(r.timezone!)}`}
              </button>
            </li>
          ))}
        </ul>
      ) : query.trim().length >= 2 && !searching && !error ? (
        <span className={ui.fine}>No matches yet. Try the nearest big city.</span>
      ) : null}
      {error ? <span className={ui.error}>{error}</span> : null}
      <div className={ui.row}>
        <span className={ui.fine}>{valid(place.tz) ? `${place.where ?? place.tz} · now ${nowIn(place.tz)}` : "Search and pick a place"}</span>
        <button type="button" className={ui.btnSmall} disabled={i === 0} onClick={() => onMove(-1)} aria-label={`Move place ${i + 1} up`}>
          Up
        </button>
        <button type="button" className={ui.btnSmall} disabled={i === count - 1} onClick={() => onMove(1)} aria-label={`Move place ${i + 1} down`}>
          Down
        </button>
        <button type="button" className={ui.btnSmall} onClick={onRemove} aria-label={`Remove place ${i + 1}`}>
          Remove
        </button>
      </div>
    </div>
  );
}

export function WorldClockCard({ initial }: { initial: Place[] }) {
  const [places, setPlaces] = useState<Place[]>(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const move = (i: number, d: number) =>
    setPlaces((l) => {
      const n = [...l];
      const [x] = n.splice(i, 1);
      n.splice(i + d, 0, x);
      return n;
    });

  function save(e: React.FormEvent) {
    e.preventDefault();
    const bad = places.findIndex((p) => !valid(p.tz));
    if (bad >= 0) return setMsg({ error: `Place ${bad + 1}: search for a city or country and pick it.` });
    start(async () => {
      const r = await saveWorldClocks(places.map((p) => ({ label: p.label.trim(), tz: p.tz })));
      setMsg(r.error ? { error: r.error } : { ok: places.length ? "Saved. The World Clock page is on your frame within a minute." : "Saved. The World Clock page is off the frame." });
    });
  }

  return (
    <section className={ui.card} aria-labelledby="world-h">
      <h2 className={ui.cardTitle} id="world-h">
        World Clock
      </h2>
      <p className={ui.help}>Up to {MAX} places, each with its own time and date on the frame&apos;s World Clock page. The clocks tick on the frame every minute.</p>
      <form onSubmit={save} style={{ display: "grid", gap: 16 }}>
        {places.map((p, i) => (
          <PlaceRow
            key={i}
            i={i}
            place={p}
            count={places.length}
            onChange={(np) => setPlaces((l) => l.map((x, j) => (j === i ? np : x)))}
            onMove={(d) => move(i, d)}
            onRemove={() => setPlaces((l) => l.filter((_, j) => j !== i))}
          />
        ))}
        <div className={ui.row}>
          {places.length < MAX ? (
            <button type="button" className={ui.btnGhost} onClick={() => setPlaces((l) => [...l, { label: "", tz: "" }])}>
              Add a place
            </button>
          ) : null}
          <button type="submit" className={ui.btn} disabled={pending}>
            {pending ? "Saving…" : "Save places"}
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
      </form>
    </section>
  );
}
