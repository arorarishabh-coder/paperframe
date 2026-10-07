"use client";

import { useState, useTransition } from "react";
import { saveBins, type BinsInput } from "./bins-actions";
import ui from "../ui.module.css";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Trash & recycling: no page of its own, just a small icon beside collection days on the Agenda. */
export function BinsCard({ initial }: { initial: BinsInput }) {
  const [v, setV] = useState<BinsInput>(initial);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const daySelect = (label: string, value: number | null, set: (d: number | null) => void) => (
    <label className={ui.field}>
      <span className={ui.fieldLabel}>{label}</span>
      <select className={ui.select} value={value ?? ""} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}>
        <option value="">None</option>
        {DAYS.map((d, i) => (
          <option key={d} value={i}>
            {d}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className={ui.card} aria-labelledby="bins-h">
      <h2 className={ui.cardTitle} id="bins-h">
        Trash &amp; recycling
      </h2>
      <p className={ui.help}>A small trash or recycling icon appears beside collection days on the Agenda page, so you see it the day before.</p>
      <div className={ui.grid2}>
        {daySelect("Trash day", v.trash_day, (d) => setV({ ...v, trash_day: d }))}
        {daySelect("Recycling day", v.recycling_day, (d) => setV({ ...v, recycling_day: d }))}
        {v.recycling_day !== null ? (
          <label className={ui.field}>
            <span className={ui.fieldLabel}>Recycling is collected</span>
            <select className={ui.select} value={v.recycling_every} onChange={(e) => setV({ ...v, recycling_every: e.target.value === "2" ? 2 : 1 })}>
              <option value={1}>Every week</option>
              <option value={2}>Every other week</option>
            </select>
          </label>
        ) : null}
        {v.recycling_day !== null && v.recycling_every === 2 ? (
          <label className={ui.field}>
            <span className={ui.fieldLabel}>A recent or upcoming recycling date</span>
            <input className={ui.input} type="date" value={v.recycling_anchor ?? ""} onChange={(e) => setV({ ...v, recycling_anchor: e.target.value || null })} />
          </label>
        ) : null}
      </div>
      <div className={ui.row}>
        <button
          type="button"
          className={ui.btn}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveBins(v);
              setMsg(r.error ? { error: r.error } : { ok: "Saved. The Agenda shows it within a few minutes." });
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
