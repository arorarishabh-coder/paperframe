"use client";

import { useState, useTransition } from "react";
import { EVENT_TYPES, WHEN_LABELS } from "@/lib/data/events-feed";
import { findPlaces, type Place } from "./actions";
import { saveEvents, type EventsInput } from "./events-actions";
import ui from "../ui.module.css";

/** Local events: where, how far, when, what kinds, favourites, and the family filter. */
export function EventsCard({ initial, weatherCity }: { initial: EventsInput; weatherCity: string | null }) {
  const [v, setV] = useState<EventsInput>(initial);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [kw, setKw] = useState(initial.keywords.join(", "));
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const search = () =>
    start(async () => {
      const r = await findPlaces(query);
      if (r.error) setMsg({ error: r.error });
      else setFound(r.data ?? []);
    });
  return (
    <section className={ui.card} aria-labelledby="events-h">
      <h2 className={ui.cardTitle} id="events-h">
        Local events
      </h2>
      <p className={ui.help}>The week&apos;s most relevant events near you on the frame: concerts, games, shows and family events, from Ticketmaster.</p>

      <div className={ui.field}>
        <span className={ui.fieldLabel}>Where</span>
        <span>
          {v.place ? `${v.place.label} ` : `${weatherCity ? weatherCity.split(",")[0] : "Your weather city"} (the weather city) `}
          {v.place ? (
            <button type="button" className={ui.link} onClick={() => setV({ ...v, place: null })}>
              use the weather city
            </button>
          ) : null}
        </span>
        <div className={ui.row}>
          <input className={ui.input} style={{ flex: "1 1 200px" }} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Another city or zip code" aria-label="Search another city or zip code" />
          <button type="button" className={ui.btnSmall} onClick={search} disabled={pending || query.trim().length < 2}>
            Search
          </button>
        </div>
        {found ? (
          found.length ? (
            <div className={ui.row}>
              {found.map((p) => (
                <button
                  key={`${p.lat},${p.lon}`}
                  type="button"
                  className={ui.btnSmall}
                  onClick={() => {
                    setV({ ...v, place: { label: p.label.split(",")[0], lat: p.lat, lon: p.lon } });
                    setFound(null);
                    setQuery("");
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          ) : (
            <span className={ui.fine}>No places found.</span>
          )
        ) : null}
      </div>

      <div className={ui.grid2}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Within</span>
          <select className={ui.select} value={v.radius} onChange={(e) => setV({ ...v, radius: Number(e.target.value) })}>
            {[5, 10, 15, 25, 40, 60, 100].map((m) => (
              <option key={m} value={m}>
                {m} miles
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>When</span>
          <select className={ui.select} value={v.when} onChange={(e) => setV({ ...v, when: e.target.value as EventsInput["when"] })}>
            {(Object.keys(WHEN_LABELS) as (keyof typeof WHEN_LABELS)[]).map((w) => (
              <option key={w} value={w}>
                {WHEN_LABELS[w]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <fieldset style={{ border: 0, padding: 0, display: "grid", gap: 6 }}>
        <legend className={ui.fieldLabel}>Kinds of events</legend>
        <div className={ui.row}>
          {EVENT_TYPES.map((t) => (
            <label key={t.id} style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={v.types.includes(t.id)} onChange={(e) => setV({ ...v, types: e.target.checked ? [...v.types, t.id] : v.types.filter((x) => x !== t.id) })} />
              {t.label}
            </label>
          ))}
        </div>
      </fieldset>

      <label className={ui.field}>
        <span className={ui.fieldLabel}>Favourites, always shown when on (up to 5, comma-separated)</span>
        <input className={ui.input} value={kw} onChange={(e) => setKw(e.target.value)} placeholder="e.g. Disney on Ice, Cowboys, Taylor Swift" maxLength={200} />
      </label>

      <label style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={v.family} onChange={(e) => setV({ ...v, family: e.target.checked })} />
        Family-friendly: hide events with crude or adults-only titles
      </label>

      <div className={ui.row}>
        <button
          type="button"
          className={ui.btn}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveEvents({ ...v, keywords: kw.split(",").map((k) => k.trim()).filter(Boolean) });
              setMsg(r.error ? { error: r.error } : { ok: "Saved. Events are on the way to the frame." });
            })
          }
        >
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
