import { fitWords, HAIR, INK, Label, Page, Text, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { MedsData } from "../types";

const PAD = 36;
const NAME_W = 150; // the person column
const TOP = 112; // first row, below the title and the times of day
const BOTTOM = 432; // rows stop here; yesterday's line sits below
const ENTRY = 18; // medicine name size
const NOTE = 16;

type Person = MedsData["people"][number];
type Entry = Person["cells"][number][number];

const colWidth = (slots: number, width: number) => Math.floor((width - PAD * 2 - NAME_W) / Math.max(1, slots));
const perLine = (w: number, size: number) => Math.max(6, Math.floor((w - 10) / (size * 0.55)));
const entryText = (e: Entry) => (e.dose ? `${e.name} · ${e.dose}` : e.name);

/** Medicine text is never cut: a dose or note missing a word ("100" for "100 mcg") would mislead. */
function entryLines(e: Entry, w: number) {
  const one = wrapLines(entryText(e), perLine(w, ENTRY));
  if (one <= 2 || !e.dose) return { split: false, main: one, dose: 0 };
  return { split: true, main: wrapLines(e.name, perLine(w, ENTRY)), dose: wrapLines(e.dose, perLine(w, NOTE)) };
}
function entryHeight(e: Entry, w: number) {
  const l = entryLines(e, w);
  return l.main * 23 + l.dose * 21 + (e.note ? wrapLines(e.note, perLine(w, NOTE)) * 21 : 0) + 8;
}
function rowHeight(p: Person, w: number) {
  const nameLines = Math.min(2, wrapLines(p.name, perLine(NAME_W, 20)));
  const cells = p.cells.map((c) => c.reduce((h, e) => h + entryHeight(e, w), 0));
  return Math.max(nameLines * 25, ...cells) + 16;
}

/** The people that fit (in order), and how many were left out. Used by the data step, so "more" is drawn. */
export function fitMeds(people: Person[], slots: number, width = 800): { people: Person[]; more: number } {
  const w = colWidth(slots, width);
  const out: Person[] = [];
  let y = TOP;
  for (const p of people) {
    const h = rowHeight(p, w);
    if (y + h > BOTTOM) break;
    out.push(p);
    y += h;
  }
  return { people: out, more: people.length - out.length };
}

/**
 * Medicines: one row per person, one column per time of day used today. Drawn once a day from
 * the plan; ticking happens in the app. Yesterday's untickeds (if any) at the foot.
 */
export function MedsPage({ data, profile }: { data: MedsData; profile: PanelProfile }) {
  const w = colWidth(data.slots.length, profile.width);
  let y = TOP;
  const rows = data.people.map((p) => {
    const top = y;
    y += rowHeight(p, w);
    return { p, top, h: y - top };
  });
  const foot = [data.yesterday, data.more ? `and ${data.more} more ${data.more === 1 ? "person" : "people"} in the app` : null].filter(Boolean).join(" · ");
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px 22px`, position: "relative" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Medicines</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      {data.slots.map((s, i) => (
        <div key={s.key} style={{ position: "absolute", left: PAD + NAME_W + i * w, top: TOP - 30, width: w, display: "flex" }}>
          <Label size={13}>{s.label}</Label>
        </div>
      ))}
      {rows.map(({ p, top, h }, ri) => (
        <div key={ri} style={{ position: "absolute", left: PAD, top, width: profile.width - PAD * 2, height: h, display: "flex", borderTop: `${HAIR}px solid ${INK}` }}>
          <Text style={{ width: NAME_W, fontSize: 20, lineHeight: 1.25, paddingTop: 8, paddingRight: 10 }}>{fitWords(p.name, perLine(NAME_W, 20), 2)}</Text>
          {p.cells.map((cell, ci) => (
            <div key={ci} style={{ width: w, display: "flex", flexDirection: "column", paddingTop: 8, paddingRight: 10 }}>
              {cell.map((e, ei) => (
                <div key={ei} style={{ display: "flex", flexDirection: "column", marginBottom: 8 }}>
                  <Text style={{ fontSize: ENTRY, lineHeight: 1.28, width: w - 10 }}>{entryLines(e, w).split ? e.name : entryText(e)}</Text>
                  {entryLines(e, w).split ? <Text style={{ fontSize: NOTE, lineHeight: 1.3, width: w - 10 }}>{e.dose}</Text> : null}
                  {e.note ? <Text style={{ fontSize: NOTE, lineHeight: 1.3, width: w - 10 }}>{e.note}</Text> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      ))}
      {foot ? (
        <div style={{ position: "absolute", left: PAD, top: BOTTOM + 8, width: profile.width - PAD * 2, display: "flex", borderTop: `${HAIR}px solid ${INK}`, paddingTop: 8 }}>
          <Text style={{ fontSize: 16 }}>{fitWords(foot, 82, 1)}</Text>
        </div>
      ) : null}
    </Page>
  );
}
