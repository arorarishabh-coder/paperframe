"use client";

import { useRef, useState, useTransition } from "react";
import { ROUTINE_ICON_IDS, ROUTINE_ICONS, RoutineGlyph, type RoutineIcon } from "@/render/routine-icons";
import { addRoutine, deleteRoutine, saveRoutine, toggleStep, type RoutineInput } from "./actions";
import ui from "../ui.module.css";
import kids from "../kids.module.css";

export type RoutineView = {
  id: string;
  name: string;
  child_name: string | null;
  start_time: string;
  end_time: string;
  days: number[];
  steps: { icon: RoutineIcon; label: string }[];
  window: string;
  done: number[];
  live: boolean; // its window is open now: it's on the frame
  child_age: number | null;
  results_time: string | null;
  ai_messages: boolean;
  latest: { when: string; done: number; total: number; message: string; week: { label: string; state: "full" | "part" | "none" | "off" | "future" }[] } | null;
};

const WEEK_GLYPH = { full: "★", part: "✪", none: "☆", off: "–", future: "·" } as const;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const fmtTime = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

export function RoutineBoard({ routines }: { routines: RoutineView[] }) {
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const add = (kind: "morning" | "bedtime") =>
    start(async () => {
      const r = await addRoutine(kind);
      setError(r.error ?? null);
    });
  return (
    <>
      {routines.map((r) => (
        <RoutineCard key={r.id} r={r} />
      ))}
      <section className={ui.card} aria-labelledby="add-routine-h">
        <h2 className={ui.cardTitle} id="add-routine-h">
          {routines.length ? "Add another routine" : "Start a routine"}
        </h2>
        <p className={ui.help}>Ready-made steps you can change. The chart shows on the frame only at its time, and every day starts fresh.</p>
        <div className={ui.row}>
          <button type="button" className={ui.btn} disabled={pending} onClick={() => add("morning")}>
            Add Morning
          </button>
          <button type="button" className={ui.btn} disabled={pending} onClick={() => add("bedtime")}>
            Add Bedtime
          </button>
          {error ? (
            <span className={ui.error} role="alert">
              {error}
            </span>
          ) : null}
        </div>
      </section>
    </>
  );
}

function RoutineCard({ r }: { r: RoutineView }) {
  const [done, setDone] = useState<number[]>(r.done);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const latest = useRef(0);
  const tap = (i: number) => {
    const ticket = ++latest.current;
    setDone((d) => (d.includes(i) ? d.filter((n) => n !== i) : [...d, i])); // at once on the phone
    start(async () => {
      const res = await toggleStep(r.id, i);
      if (ticket !== latest.current) return; // a newer tap is on its way: its answer wins
      if (res.error) setError(res.error);
      else {
        setError(null);
        if (res.data) setDone(res.data.done);
      }
    });
  };
  const title = r.child_name ? `${r.name} · ${r.child_name}` : r.name;
  const when = r.days.length === 7 ? "every day" : r.days.map((d) => DAY_NAMES[d]).join(" ");
  return (
    <section className={ui.card} aria-labelledby={`r-${r.id}`}>
      <div className={ui.cardHead}>
        <h2 className={ui.cardTitle} id={`r-${r.id}`}>
          {title}
        </h2>
        <span className={ui.fine}>{`${r.window} · ${when}${r.live ? " · on the frame now" : ""}`}</span>
      </div>
      <p className={ui.fine} role="status">{`Today: ${done.length} of ${r.steps.length} done${done.length === r.steps.length ? " · all done!" : ""}`}</p>
      <div className={kids.tiles}>
        {r.steps.map((s, i) => (
          <button key={i} type="button" className={kids.tile} aria-pressed={done.includes(i)} onClick={() => tap(i)} aria-label={s.label}>
            <RoutineGlyph icon={s.icon} size={56} ink={done.includes(i) ? "#ecebe7" : "#111111"} paper={done.includes(i) ? "#111111" : "#ecebe7"} />
            <span>{s.label}</span>
            {done.includes(i) ? (
              <span className={kids.star} aria-hidden>
                ★
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
      {r.latest ? (
        <div style={{ display: "grid", gap: 6, padding: "12px 14px", border: "1px solid var(--rule)", borderRadius: 12 }}>
          <span className={ui.fine}>{`Latest results · ${r.latest.when} · ${r.latest.done} of ${r.latest.total} steps`}</span>
          <span style={{ fontSize: 19 }}>{r.latest.message}</span>
          <span aria-label={`This week: ${r.latest.week.filter((w) => w.state === "full").length} days with every step`} style={{ letterSpacing: 6, fontSize: 20 }}>
            {r.latest.week.map((w, i) => (
              <span key={i} title={"MTWTFSS"[i]}>
                {WEEK_GLYPH[w.state]}
              </span>
            ))}
          </span>
          <span className={ui.fine}>{r.results_time ? `Shown on the frame at ${fmtTime(r.results_time)}${r.ai_messages ? " · message by Plum's AI helper when available" : ""}` : "Results page is off"}</span>
        </div>
      ) : null}
      <details>
        <summary className={ui.link} style={{ cursor: "pointer" }}>
          Change steps, times or days
        </summary>
        <Editor r={r} />
      </details>
    </section>
  );
}

function Editor({ r }: { r: RoutineView }) {
  const [v, setV] = useState<RoutineInput>({ name: r.name, child_name: r.child_name ?? "", start_time: r.start_time.slice(0, 5), end_time: r.end_time.slice(0, 5), days: r.days, steps: r.steps, child_age: r.child_age, results_time: r.results_time, ai_messages: r.ai_messages });
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const setStep = (i: number, s: Partial<{ icon: string; label: string }>) => setV({ ...v, steps: v.steps.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= v.steps.length) return;
    const steps = [...v.steps];
    [steps[i], steps[j]] = [steps[j], steps[i]];
    setV({ ...v, steps });
  };
  return (
    <div style={{ display: "grid", gap: 14, marginTop: 12 }}>
      <div className={ui.grid2}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Name</span>
          <input className={ui.input} value={v.name} maxLength={30} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Child&apos;s name (optional)</span>
          <input className={ui.input} value={v.child_name} maxLength={30} onChange={(e) => setV({ ...v, child_name: e.target.value })} placeholder="e.g. Ava" />
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Starts</span>
          <input className={ui.input} type="time" value={v.start_time} onChange={(e) => setV({ ...v, start_time: e.target.value })} />
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Ends</span>
          <input className={ui.input} type="time" value={v.end_time} onChange={(e) => setV({ ...v, end_time: e.target.value })} />
        </label>
      </div>
      <div className={ui.grid2}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Child&apos;s age (shapes the wording)</span>
          <select className={ui.select} value={v.child_age ?? ""} onChange={(e) => setV({ ...v, child_age: e.target.value === "" ? null : Number(e.target.value) })}>
            <option value="">Not set</option>
            {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </label>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Show the results on the frame at</span>
          <input className={ui.input} type="time" value={v.results_time ?? ""} disabled={v.results_time === null} onChange={(e) => setV({ ...v, results_time: e.target.value || null })} />
        </label>
      </div>
      <label className={kids.day}>
        <input type="checkbox" checked={v.results_time !== null} onChange={(e) => setV({ ...v, results_time: e.target.checked ? (v.start_time >= "16:00" ? "06:30" : "15:30") : null })} />
        Show a results page (steps done, this week&apos;s stars and a message) for an hour. Bedtime results show the next morning.
      </label>
      <label className={kids.day}>
        <input type="checkbox" checked={v.ai_messages} onChange={(e) => setV({ ...v, ai_messages: e.target.checked })} />
        Write the message with AI (Claude). Off by default. Only the age, morning or bedtime, and the steps done are sent, never the name; every message is checked against kind-words rules, with built-in messages as a fallback.
      </label>
      <fieldset style={{ border: 0, padding: 0 }}>
        <legend className={ui.fieldLabel}>Days</legend>
        <div className={kids.days}>
          {DAY_NAMES.map((d, i) => (
            <label key={d} className={kids.day}>
              <input type="checkbox" checked={v.days.includes(i)} onChange={(e) => setV({ ...v, days: e.target.checked ? [...v.days, i] : v.days.filter((x) => x !== i) })} />
              {d}
            </label>
          ))}
        </div>
      </fieldset>
      <div style={{ display: "grid", gap: 8 }}>
        <span className={ui.fieldLabel}>Steps (up to 8)</span>
        {v.steps.map((s, i) => (
          <div key={i} className={kids.stepRow}>
            <select className={ui.select} value={s.icon} onChange={(e) => setStep(i, { icon: e.target.value })} aria-label={`Picture for step ${i + 1}`}>
              {ROUTINE_ICON_IDS.map((id) => (
                <option key={id} value={id}>
                  {ROUTINE_ICONS[id].label}
                </option>
              ))}
            </select>
            <input className={ui.input} value={s.label} maxLength={18} onChange={(e) => setStep(i, { label: e.target.value })} aria-label={`Words for step ${i + 1}`} />
            <span className={ui.row} style={{ gap: 4 }}>
              <button type="button" className={ui.btnSmall} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move step ${i + 1} up`}>
                ↑
              </button>
              <button type="button" className={ui.btnSmall} onClick={() => move(i, 1)} disabled={i === v.steps.length - 1} aria-label={`Move step ${i + 1} down`}>
                ↓
              </button>
              <button type="button" className={ui.btnSmall} onClick={() => setV({ ...v, steps: v.steps.filter((_, j) => j !== i) })} aria-label={`Remove step ${i + 1}`}>
                Remove
              </button>
            </span>
          </div>
        ))}
        {v.steps.length < 8 ? (
          <button type="button" className={ui.btnSmall} style={{ justifySelf: "start" }} onClick={() => setV({ ...v, steps: [...v.steps, { icon: "water", label: "Drink water" }] })}>
            Add a step
          </button>
        ) : null}
      </div>
      <div className={ui.row}>
        <button
          type="button"
          className={ui.btn}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await saveRoutine(r.id, v);
              setMsg(res.error ? { error: res.error } : { ok: "Saved." });
            })
          }
        >
          {pending ? "Saving…" : "Save routine"}
        </button>
        <button
          type="button"
          className={ui.link}
          disabled={pending}
          onClick={() => {
            if (confirm(`Delete the ${r.name} routine?`))
              start(async () => {
                const res = await deleteRoutine(r.id);
                if (res.error) setMsg({ error: res.error });
              });
          }}
        >
          Delete routine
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
    </div>
  );
}
