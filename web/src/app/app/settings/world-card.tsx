"use client";

import { useState, useTransition } from "react";
import { saveWorldClocks } from "./world-actions";
import ui from "../ui.module.css";

type Place = { label: string; tz: string };
const MAX = 6;

/** Any zone the browser recognises (the suggestion list uses some older names, e.g. Asia/Calcutta). */
function valid(tz: string) {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const city = (tz: string) => (tz.split("/").pop() ?? tz).replace(/_/g, " ");

/** "Asia/Kolkata — 8:00 AM" so a zone is easy to recognise in the list. */
function nowIn(tz: string) {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(new Date());
  } catch {
    return "";
  }
}

export function WorldClockCard({ initial, timezones }: { initial: Place[]; timezones: string[] }) {
  const [places, setPlaces] = useState<Place[]>(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (i: number, p: Partial<Place>) => setPlaces((l) => l.map((x, j) => (j === i ? { ...x, ...p } : x)));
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
    if (bad >= 0) return setMsg({ error: `Place ${bad + 1}: pick a time zone from the list.` });
    start(async () => {
      const r = await saveWorldClocks(places.map((p) => ({ label: p.label.trim() || city(p.tz), tz: p.tz })));
      setMsg(r.error ? { error: r.error } : { ok: places.length ? "Saved. The World Clock page is on your frame within a minute." : "Saved. The World Clock page is off the frame." });
    });
  }

  return (
    <section className={ui.card} aria-labelledby="world-h">
      <h2 className={ui.cardTitle} id="world-h">
        World Clock
      </h2>
      <p className={ui.help}>Up to {MAX} places, each with its own time and date on the frame&apos;s World Clock page. The clocks tick on the frame every minute.</p>
      <datalist id="tz-list">
        {timezones.map((z) => (
          <option key={z} value={z} />
        ))}
      </datalist>
      <form onSubmit={save} style={{ display: "grid", gap: 14 }}>
        {places.map((p, i) => (
          <div key={i} style={{ display: "grid", gap: 6 }}>
            <div className={ui.grid2}>
              <label className={ui.field}>
                <span className={ui.fieldLabel}>{`Place ${i + 1} time zone`}</span>
                <input
                  className={ui.input}
                  list="tz-list"
                  value={p.tz}
                  onChange={(e) => set(i, { tz: e.target.value.trim(), label: p.label && p.label !== city(p.tz) ? p.label : "" })}
                  placeholder="Type a city, e.g. Kolkata or London"
                  autoComplete="off"
                  spellCheck={false}
                />
              </label>
              <label className={ui.field}>
                <span className={ui.fieldLabel}>{`Place ${i + 1} name on the frame`}</span>
                <input className={ui.input} value={p.label} maxLength={30} onChange={(e) => set(i, { label: e.target.value })} placeholder={valid(p.tz) ? city(p.tz) : "e.g. Mom & Dad"} />
              </label>
            </div>
            <div className={ui.row}>
              <span className={ui.fine}>{valid(p.tz) ? `Now ${nowIn(p.tz)}` : p.tz ? "Not a time zone yet: pick one from the list" : ""}</span>
              <button type="button" className={ui.btnSmall} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move place ${i + 1} up`}>
                Up
              </button>
              <button type="button" className={ui.btnSmall} disabled={i === places.length - 1} onClick={() => move(i, 1)} aria-label={`Move place ${i + 1} down`}>
                Down
              </button>
              <button type="button" className={ui.btnSmall} onClick={() => setPlaces((l) => l.filter((_, j) => j !== i))} aria-label={`Remove place ${i + 1}`}>
                Remove
              </button>
            </div>
          </div>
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
