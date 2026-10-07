import { fitWords, HAIR, INK, Label, Page, Text, VRule, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { AgendaData } from "../types";

const PAD_X = 36;
const GAP = 28;
const COL_HEIGHT = 330; // px for rows under the header (above any "and N more" line)
const CHARS = 21; // conservative chars per line for a 19px title in a column

type Ev = AgendaData["days"][number]["events"][number];
const LOC_CHARS = 26; // 16px location line (conservative)
const timeLines = (t: string) => (t.startsWith("Until ") ? 2 : 1); // "Until 12:30 PM" takes two lines at 86px
const rowHeight = (e: Ev) => Math.max(Math.min(3, wrapLines(e.title, CHARS)) * 23 + (e.location ? 20 : 0), timeLines(e.time) * 21) + 10;

/**
 * Fill a column in order by estimated height and stop at the first row that doesn't fit; everything
 * after it is counted in "and N more". Never skips ahead, so a hidden day can't look free.
 */

/** "Until 12:30 PM" goes on two deliberate lines ("Until" / "12:30 PM"); other times on one. */
function TimeCell({ time }: { time: string }) {
  const until = time.startsWith("Until ") ? time.slice(6) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 86, flexShrink: 0 }}>
      <Text style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.2 }}>{until ? "Until" : time}</Text>
      {until ? <Text style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.2 }}>{until}</Text> : null}
    </div>
  );
}

/** Collection-day icons beside a day's heading: the familiar symbols, solid so they read at 20 px. */
function TrashIcon() {
  // The usual trash can: lid with a handle over a tapered can with three ribs.
  return (
    <svg key="trash" width={21} height={21} viewBox="0 0 24 24">
      <path fill={INK} d="M9 2.5h6l1 1.5h4.5v2.5h-17V4H8z M5 8h14l-1.3 13.2a1.6 1.6 0 0 1-1.6 1.3H7.9a1.6 1.6 0 0 1-1.6-1.3z" />
      <path fill="none" stroke="#fff" strokeWidth={1.4} strokeLinecap="round" d="M9.4 11v8 M12 11v8 M14.6 11v8" />
    </svg>
  );
}
function RecycleIcon() {
  // The universal recycling symbol: three chasing arrows around a triangle (one arrow, turned twice).
  const arrow = "M8.6 4.9 L10.9 1.9 Q12 0.6 13.1 1.9 L16.7 7.6 L18.6 6.5 L17.6 11.6 L12.7 10.2 L14.6 9 L12 4.7 L10.5 7.1 Z";
  return (
    <svg key="recycling" width={24} height={24} viewBox="0 0 24 24">
      <g fill={INK}>
        <path d={arrow} />
        <path d={arrow} transform="rotate(120 12 13.2)" />
        <path d={arrow} transform="rotate(240 12 13.2)" />
      </g>
    </svg>
  );
}

function fit(days: AgendaData["days"]) {
  const out: { label: string; events: Ev[]; bins: ("trash" | "recycling")[] }[] = [];
  let used = 0;
  let hidden = 0;
  let full = false;
  for (const d of days) {
    if (!d.events.length && !d.bins?.length) continue; // a collection day shows even with no events (just its heading + icon)
    const labelH = (out.length ? 30 : 22) + (d.bins?.length ? 7 : 0); // the 24 px icons make the heading a little taller
    if (full || used + labelH + (d.events.length ? rowHeight(d.events[0]) : 0) > COL_HEIGHT) {
      full = true;
      hidden += d.events.length;
      continue;
    }
    used += labelH;
    const day = { label: d.label, events: [] as Ev[], bins: d.bins ?? [] };
    for (const e of d.events) {
      const h = rowHeight(e);
      if (full || used + h > COL_HEIGHT) {
        full = true;
        hidden++;
        continue;
      }
      day.events.push(e);
      used += h;
    }
    out.push(day);
  }
  return { days: out, hidden };
}

function Row({ e }: { e: Ev }) {
  return (
    <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
      <TimeCell time={e.time} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <Text style={{ display: "block", fontSize: 19, lineHeight: 1.2, lineClamp: 3, wordBreak: "break-word" }}>{fitWords(e.title, CHARS, 3)}</Text>
        {e.location ? <Text style={{ display: "block", fontSize: 16, marginTop: 2, lineClamp: 1, wordBreak: "break-word" }}>{fitWords(e.location, LOC_CHARS, 1)}</Text> : null}
      </div>
    </div>
  );
}

function Column({ days, width, empty }: { days: AgendaData["days"]; width: number; empty: string }) {
  const { days: shown, hidden } = fit(days);
  return (
    <div style={{ display: "flex", flexDirection: "column", width }}>
      {shown.length ? (
        shown.map((d, i) => (
          <div key={d.label} style={{ display: "flex", flexDirection: "column", marginTop: i ? 14 : 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Label size={14}>{d.label}</Label>
              {d.bins.map((b) => (b === "trash" ? TrashIcon() : RecycleIcon()))}
            </div>
            {d.events.map((e, j) => (
              <Row key={j} e={e} />
            ))}
          </div>
        ))
      ) : (
        <Text style={{ fontSize: 22, fontStyle: "italic", fontWeight: 400, marginTop: 4 }}>{empty}</Text>
      )}
      {hidden ? <Text style={{ fontSize: 16, marginTop: "auto" }}>{`and ${hidden} more in your calendar`}</Text> : null}
    </div>
  );
}

export function AgendaPage({ data, profile }: { data: AgendaData; profile: PanelProfile }) {
  const colW = (profile.width - PAD_X * 2 - GAP * 2 - HAIR) / 2;
  const [today, ...rest] = data.days;
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Agenda</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      <div style={{ display: "flex", flex: 1, gap: GAP, marginTop: 16 }}>
        <Column days={today ? [today] : []} width={colW} empty="Nothing scheduled today" />
        <VRule />
        <Column days={rest} width={colW} empty="A quiet week ahead" />
      </div>
    </Page>
  );
}
