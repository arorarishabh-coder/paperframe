"use client";

import { useState, useTransition } from "react";
import { savePlaces, type PlaceInput } from "./places-actions";
import ui from "../ui.module.css";

export type PlaceStatus = { label: string; address: string; minutes: number | null; via: string | null; error: string | null; when: string | null };

const MAX = 3;
const EXAMPLES = ["Office", "School", "Gym"];

export function PlacesCard({ home, places, connected }: { home: PlaceInput; places: PlaceStatus[]; connected: boolean }) {
  const [h, setH] = useState<PlaceInput>(home);
  const [list, setList] = useState<PlaceInput[]>(places.length ? places.map((p) => ({ label: p.label, address: p.address })) : [{ label: "", address: "" }]);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const set = (i: number, k: keyof PlaceInput, v: string) => setList((l) => l.map((p, j) => (j === i ? { ...p, [k]: v } : p)));

  function save(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await savePlaces({ home: h, places: list.filter((p) => p.address.trim()) });
      if (r.error) return setMsg({ error: r.error });
      setMsg({ ok: r.data?.connected ? "Saved. Drive times are on your frame within a minute." : "Saved. Drive times start once Google Maps is connected." });
    });
  }

  return (
    <section className={ui.card} aria-labelledby="places-h">
      <h2 className={ui.cardTitle} id="places-h">
        Places
      </h2>
      <p className={ui.help}>
        Drive times with live traffic from home to up to {MAX} places, on the frame&apos;s Commute page. They update every 20 minutes from 5 AM to 10 PM.
        {connected ? "" : " Google Maps isn't connected yet, so places are saved but no times are fetched."}
      </p>
      <form onSubmit={save} style={{ display: "grid", gap: 14 }}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Home address</span>
          <input className={ui.input} value={h.address} onChange={(e) => setH({ ...h, address: e.target.value })} placeholder="123 Main St, Coppell, TX" autoComplete="street-address" />
        </label>
        {list.map((p, i) => {
          const status = places[i] && places[i].address === p.address ? places[i] : null;
          return (
            <div key={i} style={{ display: "grid", gap: 6 }}>
              <div className={ui.grid2}>
                <label className={ui.field}>
                  <span className={ui.fieldLabel}>{`Place ${i + 1} name`}</span>
                  <input className={ui.input} value={p.label} maxLength={20} onChange={(e) => set(i, "label", e.target.value)} placeholder={EXAMPLES[i]} />
                </label>
                <label className={ui.field}>
                  <span className={ui.fieldLabel}>{`Place ${i + 1} address`}</span>
                  <input className={ui.input} value={p.address} onChange={(e) => set(i, "address", e.target.value)} placeholder="Address or place name, with city" />
                </label>
              </div>
              <div className={ui.row}>
                {status?.minutes != null ? <span className={ui.fine}>{`${status.minutes} min${status.via ? ` via ${status.via}` : ""}${status.when ? ` · ${status.when}` : ""}`}</span> : null}
                {status?.error ? <span className={ui.error}>{status.error}</span> : null}
                <button type="button" className={ui.btnSmall} onClick={() => setList((l) => l.filter((_, j) => j !== i))} aria-label={`Remove place ${i + 1}`}>
                  Remove
                </button>
              </div>
            </div>
          );
        })}
        <div className={ui.row}>
          {list.length < MAX ? (
            <button type="button" className={ui.btnGhost} onClick={() => setList((l) => [...l, { label: "", address: "" }])}>
              Add a place
            </button>
          ) : null}
          <button type="submit" className={ui.btn} disabled={pending}>
            {pending ? "Checking…" : "Save places"}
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
