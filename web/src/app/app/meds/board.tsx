"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteMed, saveMed, setDose, type MedInput } from "./actions";
import ui from "../ui.module.css";
import css from "./meds.module.css";

const SLOTS = ["morning", "midday", "evening", "bedtime"] as const;
type Slot = (typeof SLOTS)[number];
type Which = "today" | "yesterday";
type WeekMark = "full" | "part" | "none" | "open" | "off";

export type MedView = {
  id: string;
  person: string;
  name: string;
  dose: string | null;
  note: string | null;
  slots: Slot[];
  days: number[];
  taken: Record<Which, Slot[]>;
  on: Record<Which, boolean>; // on the plan that day
  week: WeekMark[]; // oldest first, today last
};

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MARK: Record<WeekMark, { glyph: string; label: string }> = {
  full: { glyph: "●", label: "all taken" },
  part: { glyph: "◐", label: "some taken" },
  none: { glyph: "○", label: "not ticked" },
  open: { glyph: "·", label: "today, nothing ticked yet" },
  off: { glyph: "–", label: "not on the plan" },
};
const EMPTY: MedInput = { person: "", name: "", dose: "", note: "", slots: ["morning"], days: [0, 1, 2, 3, 4, 5, 6] };
const medLabel = (m: { name: string; dose: string | null }) => (m.dose ? `${m.name} · ${m.dose}` : m.name);

export function MedsBoard({ meds, slotLabels, weekLabels, days }: { meds: MedView[]; slotLabels: Record<Slot, string>; weekLabels: string[]; days: Record<Which, string> }) {
  const [which, setWhich] = useState<Which>("today");
  const [taken, setTaken] = useState<Record<string, Slot[]>>(() =>
    Object.fromEntries(meds.flatMap((m) => [[`today/${m.id}`, m.taken.today], [`yesterday/${m.id}`, m.taken.yesterday]])),
  );
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();
  const latest = useRef<Record<string, number>>({});

  const set = (key: string, slot: Slot, on: boolean) =>
    setTaken((t) => {
      const list = (t[key] ?? []).filter((s) => s !== slot);
      return { ...t, [key]: on ? [...list, slot] : list };
    });

  const tap = (m: MedView, slot: Slot) => {
    const day = which;
    const key = `${day}/${m.id}`;
    const id = `${key}/${slot}`;
    const ticket = (latest.current[id] = (latest.current[id] ?? 0) + 1);
    const was = (taken[key] ?? []).includes(slot);
    set(key, slot, !was); // at once on the phone
    start(async () => {
      const res = await setDose(m.id, slot, days[day], !was);
      if (ticket !== latest.current[id]) return; // a newer tap on this dose wins
      if (res.error || !res.data) {
        setError(res.error ?? "Couldn't save that tick.");
        set(key, slot, was);
        return;
      }
      setError(null);
      set(key, slot, res.data.taken);
    });
  };

  const due = meds.filter((m) => m.on[which]);
  const people = [...new Set(due.map((m) => m.person))];
  const total = due.reduce((n, m) => n + m.slots.length, 0);
  const done = due.reduce((n, m) => n + (taken[`${which}/${m.id}`] ?? []).length, 0);

  return (
    <>
      {meds.length ? (
        <section className={ui.card} aria-labelledby="meds-day-h">
          <div className={ui.cardHead}>
            <h2 className={ui.cardTitle} id="meds-day-h">
              {which === "today" ? "Today" : "Yesterday"}
            </h2>
            <div className={css.dayTabs} role="group" aria-label="Day">
              {(["today", "yesterday"] as const).map((w) => (
                <button key={w} type="button" className={`${ui.btnSmall} ${css.dayTab}`} aria-pressed={which === w} onClick={() => setWhich(w)}>
                  {w === "today" ? "Today" : "Yesterday"}
                </button>
              ))}
            </div>
          </div>
          <p className={ui.fine} role="status">
            {total ? `${done} of ${total} doses ticked${done === total ? " · all done" : ""}` : `Nothing on the plan ${which}.`}
          </p>
          {people.map((p) => (
            <div key={p} className={css.person}>
              <h3 className={css.personName}>{p}</h3>
              {SLOTS.filter((s) => due.some((m) => m.person === p && m.slots.includes(s))).map((s) => (
                <div key={s} className={css.slot}>
                  <span className={ui.fine}>{slotLabels[s]}</span>
                  <div className={css.doses}>
                    {due
                      .filter((m) => m.person === p && m.slots.includes(s))
                      .map((m) => {
                        const on = (taken[`${which}/${m.id}`] ?? []).includes(s);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            className={css.dose}
                            aria-pressed={on}
                            onClick={() => tap(m, s)}
                          >
                            <span className={css.box} aria-hidden>
                              {on ? "✓" : ""}
                            </span>
                            <span>
                              {medLabel(m)}
                              {m.note ? <span className={css.doseNote}>{m.note}</span> : null}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              ))}
            </div>
          ))}
          {error ? (
            <p className={ui.error} role="alert">
              {error}
            </p>
          ) : null}
        </section>
      ) : null}

      {meds.length ? (
        <section className={ui.card} aria-labelledby="meds-week-h">
          <h2 className={ui.cardTitle} id="meds-week-h">
            This week
          </h2>
          <div className={css.weekWrap}>
            <table className={css.week}>
              <thead>
                <tr>
                  <th scope="col">Medicine</th>
                  {weekLabels.map((l, i) => (
                    <th key={i} scope="col">
                      {i === 6 ? "Today" : l}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {meds.map((m) => (
                  <tr key={m.id}>
                    <th scope="row" style={{ fontWeight: 400 }}>
                      {m.name} <span className={ui.fine}>{m.person}</span>
                    </th>
                    {m.week.map((w, i) => (
                      <td key={i} className={css.weekMark} title={MARK[w].label}>
                        <span aria-hidden>{MARK[w].glyph}</span>
                        <span className={css.sr}>{MARK[w].label}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className={ui.fine}>● all taken · ◐ some · ○ not ticked · – not on the plan. You can still change yesterday&rsquo;s ticks above.</p>
        </section>
      ) : null}

      <Manage meds={meds} slotLabels={slotLabels} />
    </>
  );
}

function Manage({ meds, slotLabels }: { meds: MedView[]; slotLabels: Record<Slot, string> }) {
  const [editing, setEditing] = useState<string | null>(meds.length ? null : "new");
  const [form, setForm] = useState<MedInput>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [confirming, setConfirming] = useState<string | null>(null);
  const first = useRef<HTMLInputElement>(null);
  const people = [...new Set(meds.map((m) => m.person))];
  useEffect(() => {
    if (editing !== null && meds.length) first.current?.focus(); // Edit / Add moves you to the form
  }, [editing, meds.length]);

  const open = (m: MedView | null) => {
    setError(null);
    setEditing(m ? m.id : "new");
    setForm(m ? { person: m.person, name: m.name, dose: m.dose ?? "", note: m.note ?? "", slots: [...m.slots], days: [...m.days] } : { ...EMPTY, person: people[0] ?? "" });
  };
  const save = () =>
    start(async () => {
      const res = await saveMed(editing === "new" ? null : editing, form);
      if (res.error) setError(res.error);
      else {
        setError(null);
        setEditing(null);
      }
    });
  const remove = (m: MedView) =>
    start(async () => {
      const res = await deleteMed(m.id);
      setConfirming(null);
      setError(res.error ?? null);
      if (!res.error && editing === m.id) setEditing(null);
    });
  const flipSlot = (s: string) => setForm((f) => ({ ...f, slots: f.slots.includes(s) ? f.slots.filter((x) => x !== s) : [...f.slots, s] }));
  const flipDay = (d: number) => setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] }));

  return (
    <section className={ui.card} aria-labelledby="meds-manage-h">
      <div className={ui.cardHead}>
        <h2 className={ui.cardTitle} id="meds-manage-h">
          {meds.length ? "Medicines & vitamins" : "Add the first medicine"}
        </h2>
        {editing === null ? (
          <button type="button" className={ui.btnSmall} onClick={() => open(null)}>
            Add
          </button>
        ) : null}
      </div>
      {meds.length ? (
        <div className={ui.list}>
          {meds.map((m) => (
            <div key={m.id} className={ui.listRow}>
              <div className={ui.grow}>
                <div>{medLabel(m)}</div>
                <div className={ui.fine}>
                  {`${m.person} · ${m.slots.map((s) => slotLabels[s]).join(", ")} · ${m.days.length === 7 ? "every day" : m.days.map((d) => DAY_NAMES[d]).join(" ")}${m.note ? ` · ${m.note}` : ""}`}
                </div>
              </div>
              <button type="button" className={ui.btnSmall} onClick={() => open(m)} disabled={pending}>
                Edit
              </button>
              {confirming === m.id ? (
                <>
                  <span className={ui.fine} role="status">{`Remove ${m.name} for ${m.person} and its history?`}</span>
                  <button type="button" className={ui.btnSmall} onClick={() => remove(m)} disabled={pending}>
                    Yes, remove
                  </button>
                  <button type="button" className={ui.btnSmall} onClick={() => setConfirming(null)} disabled={pending}>
                    Keep
                  </button>
                </>
              ) : (
                <button type="button" className={ui.btnSmall} onClick={() => setConfirming(m.id)} disabled={pending} aria-label={`Remove ${m.name} for ${m.person}`}>
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className={ui.help}>Add each person&rsquo;s medicines and vitamins with the times they take them. The frame lists today&rsquo;s plan by person and time of day.</p>
      )}
      {editing !== null ? (
        <div style={{ display: "grid", gap: 16 }}>
          <div className={ui.grid2}>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Who</span>
              <input ref={first} className={ui.input} value={form.person} maxLength={24} list="med-people" placeholder="Dad, Ava…" onChange={(e) => setForm({ ...form, person: e.target.value })} />
              <datalist id="med-people">
                {people.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Medicine or vitamin</span>
              <input className={ui.input} value={form.name} maxLength={40} placeholder="Vitamin D" onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Dose (optional)</span>
              <input className={ui.input} value={form.dose} maxLength={30} placeholder="2000 IU, 1 tablet" onChange={(e) => setForm({ ...form, dose: e.target.value })} />
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Note (optional)</span>
              <input className={ui.input} value={form.note} maxLength={40} placeholder="with food" onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </label>
          </div>
          <fieldset className={ui.field} style={{ border: 0, padding: 0 }}>
            <legend className={ui.fieldLabel}>When</legend>
            <div className={ui.row}>
              {SLOTS.map((s) => (
                <label key={s} className={ui.check}>
                  <input type="checkbox" checked={form.slots.includes(s)} onChange={() => flipSlot(s)} />
                  {slotLabels[s]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className={ui.field} style={{ border: 0, padding: 0 }}>
            <legend className={ui.fieldLabel}>Days</legend>
            <div className={ui.row}>
              {DAY_NAMES.map((d, i) => (
                <label key={d} className={ui.check}>
                  <input type="checkbox" checked={form.days.includes(i)} onChange={() => flipDay(i)} />
                  {d}
                </label>
              ))}
            </div>
          </fieldset>
          <div className={ui.row}>
            <button type="button" className={ui.btn} onClick={save} disabled={pending}>
              {editing === "new" ? "Add medicine" : "Save"}
            </button>
            {meds.length ? (
              <button type="button" className={ui.btnGhost} onClick={() => setEditing(null)} disabled={pending}>
                Cancel
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
