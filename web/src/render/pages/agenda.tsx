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

function fit(days: AgendaData["days"]) {
  const out: { label: string; events: Ev[] }[] = [];
  let used = 0;
  let hidden = 0;
  let full = false;
  for (const d of days) {
    if (!d.events.length) continue;
    const labelH = out.length ? 30 : 22;
    if (full || used + labelH + rowHeight(d.events[0]) > COL_HEIGHT) {
      full = true;
      hidden += d.events.length;
      continue;
    }
    used += labelH;
    const day = { label: d.label, events: [] as Ev[] };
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
            <Label size={14}>{d.label}</Label>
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
