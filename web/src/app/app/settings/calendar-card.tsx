"use client";

import { useState, useTransition } from "react";
import { addCalendar, removeCalendar } from "./calendar-actions";
import ui from "../ui.module.css";

export type CalendarStatus = { id: string; label: string; source: string; events: number; synced: string | null; error: string | null };

export function CalendarCard({ feeds, max }: { feeds: CalendarStatus[]; max: number }) {
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  function add(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await addCalendar({ label, url });
      if (r.error) return setMsg({ error: r.error });
      setLabel("");
      setUrl("");
      const n = r.data?.events ?? 0;
      setMsg({ ok: `Added: ${n} event${n === 1 ? "" : "s"} in the next two weeks. The Agenda page reaches your frame within a minute.` });
    });
  }

  function remove(id: string) {
    start(async () => {
      const r = await removeCalendar(id);
      setMsg(r.error ? { error: r.error } : { ok: "Removed." });
    });
  }

  return (
    <section className={ui.card} aria-labelledby="cal-h">
      <h2 className={ui.cardTitle} id="cal-h">
        Calendars
      </h2>
      <p className={ui.help}>
        Your next two weeks on the frame&apos;s Agenda page, and today&apos;s plans on the Morning page. Read-only, refreshed every 15 minutes. Paste a private calendar link and keep it secret: anyone with it can read that calendar.
      </p>
      <details className={ui.help}>
        <summary>Where to find the link</summary>
        <p>
          <strong>Google Calendar</strong> (on a computer): Settings → pick the calendar under &quot;Settings for my calendars&quot; → Integrate calendar → copy <em>Secret address in iCal format</em>.
        </p>
        <p>
          <strong>iCloud</strong> (iPhone Calendar app): Calendars → tap ⓘ next to the calendar → turn on <em>Public Calendar</em> → Share Link → Copy.
        </p>
        <p>
          <strong>Outlook</strong>: Settings → Calendar → Shared calendars → Publish a calendar → copy the <em>ICS</em> link.
        </p>
      </details>

      {feeds.length ? (
        <ul style={{ listStyle: "none", padding: 0, margin: "4px 0 14px", display: "grid", gap: 8 }} aria-label="Your calendars">
          {feeds.map((f) => (
            <li key={f.id} className={ui.row}>
              <strong>{f.label}</strong>
              <span className={ui.fine}>{`${f.source} · ${f.events} upcoming${f.synced ? ` · synced ${f.synced}` : ""}`}</span>
              {f.error ? <span className={ui.error}>{f.error}</span> : null}
              <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => remove(f.id)} aria-label={`Remove ${f.label}`}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {feeds.length < max ? (
        <form onSubmit={add} style={{ display: "grid", gap: 14 }}>
          <div className={ui.grid2}>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Name</span>
              <input className={ui.input} value={label} maxLength={30} onChange={(e) => setLabel(e.target.value)} placeholder="Family" />
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Private calendar link</span>
              <input className={ui.input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…/basic.ics" autoComplete="off" spellCheck={false} inputMode="url" />
            </label>
          </div>
          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={pending || !url.trim()}>
              {pending ? "Checking…" : "Add calendar"}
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
      ) : (
        <p className={ui.fine}>{`That's the most calendars (${max}). Remove one to add another.`}</p>
      )}
    </section>
  );
}
