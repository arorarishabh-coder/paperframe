import { fitWords, HAIR, INK, Label, Page, Text, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { MedsData } from "../types";

const PAD = 36;
const NAME_W = 150; // the person column
const TOP = 112; // first row, below the title and the times of day
const BOTTOM = 432; // rows stop here; the foot line sits below
const ENTRY = 18; // medicine name size
const NOTE = 16;
export const MAX_MED_PAGES = 4;

type Person = MedsData["people"][number];
type Entry = Person["cells"][number][number];

const colWidth = (slots: number, width: number) => Math.floor((width - PAD * 2 - NAME_W) / Math.max(1, slots));
const perLine = (w: number, size: number) => Math.max(6, Math.floor((w - 10) / (size * 0.55)));
const entryText = (e: Entry) => (e.dose ? `${e.name} · ${e.dose}` : e.name);
// Long single words (drug names) wrap inside their column instead of running into the next one.
const wrap = { wordBreak: "break-word" as const, overflowWrap: "break-word" as const };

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
  const nameLines = wrapLines(p.name, perLine(NAME_W, 20));
  const cells = p.cells.map((c) => c.reduce((h, e) => h + entryHeight(e, w), 0));
  return Math.max(nameLines * 25, ...cells) + 16;
}

/** A person too tall for a page becomes several rows (same name), each with a share of every column. */
function splitTall(p: Person, w: number): Person[] {
  const room = BOTTOM - TOP;
  if (rowHeight(p, w) <= room) return [p];
  for (let n = Math.max(...p.cells.map((c) => c.length)) - 1; n >= 1; n--) {
    const parts = Math.ceil(Math.max(...p.cells.map((c) => c.length)) / n);
    const rows = Array.from({ length: parts }, (_, k) => ({ name: p.name, cells: p.cells.map((c) => c.slice(k * n, (k + 1) * n)) }));
    if (rows.every((r) => rowHeight(r, w) <= room)) return rows;
  }
  return p.cells[0] ? Array.from({ length: Math.max(...p.cells.map((c) => c.length)) }, (_, k) => ({ name: p.name, cells: p.cells.map((c) => c.slice(k, k + 1)) })) : [p];
}

/**
 * Today's plan split into frame pages (never dropping anyone): people in order, a tall person over
 * several rows, up to MAX_MED_PAGES pages; `more` counts people that didn't fit even then.
 */
export function paginateMeds(people: Person[], slots: number, width = 800): { pages: Person[][]; more: number } {
  const w = colWidth(slots, width);
  const pages: Person[][] = [[]];
  let y = TOP;
  let placed = 0;
  for (const p of people) {
    const rows = splitTall(p, w);
    const need = rows.reduce((h, r) => h + rowHeight(r, w), 0);
    // Keep a person's rows together when they fit on one page; otherwise flow them.
    if (y + need > BOTTOM && pages[pages.length - 1].length && need <= BOTTOM - TOP) {
      if (pages.length === MAX_MED_PAGES) break;
      pages.push([]);
      y = TOP;
    }
    let fits = true;
    for (const r of rows) {
      const h = rowHeight(r, w);
      if (y + h > BOTTOM && pages[pages.length - 1].length) {
        if (pages.length === MAX_MED_PAGES) {
          fits = false;
          break;
        }
        pages.push([]);
        y = TOP;
      }
      pages[pages.length - 1].push(r);
      y += h;
    }
    if (!fits) break;
    placed++;
  }
  return { pages, more: people.length - placed };
}

/**
 * Medicines: one row per person, one column per time of day used today. Drawn once a day from
 * the plan; ticking happens in the app. Yesterday's untickeds (if any) at the foot of page 1.
 */
export function MedsPage({ data, profile }: { data: MedsData; profile: PanelProfile }) {
  const w = colWidth(data.slots.length, profile.width);
  let y = TOP;
  const rows = data.people.map((p) => {
    const top = y;
    y += rowHeight(p, w);
    return { p, top, h: y - top };
  });
  const foot = [data.yesterday, data.more ? `${data.more} more ${data.more === 1 ? "person" : "people"} in the app` : null].filter(Boolean).join(" · ");
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px 22px`, position: "relative" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Medicines</Text>
        <Text style={{ fontSize: 16 }}>{data.page ? `${data.clock.shortDate} · ${data.page.n} of ${data.page.of}` : data.clock.shortDate}</Text>
      </div>
      {data.slots.map((s, i) => (
        <div key={s.key} style={{ position: "absolute", left: PAD + NAME_W + i * w, top: TOP - 30, width: w, display: "flex" }}>
          <Label size={13}>{s.label}</Label>
        </div>
      ))}
      {rows.map(({ p, top, h }, ri) => (
        <div key={ri} style={{ position: "absolute", left: PAD, top, width: profile.width - PAD * 2, height: h, display: "flex", borderTop: `${HAIR}px solid ${INK}` }}>
          <Text style={{ display: "block", width: NAME_W, fontSize: 20, lineHeight: 1.25, paddingTop: 8, paddingRight: 10, ...wrap }}>{p.name}</Text>
          {p.cells.map((cell, ci) => (
            <div key={ci} style={{ width: w, display: "flex", flexDirection: "column", paddingTop: 8, paddingRight: 10 }}>
              {cell.map((e, ei) => {
                const split = entryLines(e, w).split;
                return (
                  <div key={ei} style={{ display: "flex", flexDirection: "column", marginBottom: 8 }}>
                    <Text style={{ display: "block", fontSize: ENTRY, lineHeight: 1.28, width: w - 10, ...wrap }}>{split ? e.name : entryText(e)}</Text>
                    {split ? <Text style={{ display: "block", fontSize: NOTE, lineHeight: 1.3, width: w - 10, ...wrap }}>{e.dose}</Text> : null}
                    {e.note ? <Text style={{ display: "block", fontSize: NOTE, lineHeight: 1.3, width: w - 10, ...wrap }}>{e.note}</Text> : null}
                  </div>
                );
              })}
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
