import { HAIR, INK, Label, Page, Text, VRule, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { EventsData } from "../types";

/**
 * Local events (2026-10-07): the week's most relevant events nearby, by date. A date tile (weekday
 * + day number), the name (two lines at most, whole words), time · venue, and the kind of event.
 * Source credit at the top (Ticketmaster's terms).
 */
const PAD_X = 30;
const PER_LINE = 26; // characters at 18 px in a column, for the two-line name fit

/** Whole words up to two lines (never "…"). */
function twoLines(name: string) {
  const words = name.split(" ");
  while (words.length > 1 && wrapLines(words.join(" "), PER_LINE) > 2) words.pop();
  return capWord(words.join(" ").replace(/[,:;\-–—(]+$/, "").trim(), PER_LINE);
}

/** Whole words that fit one line of about `chars` characters (the venue gives way first). */
function oneLine(text: string, chars: number) {
  const words = text.replace(/^(\S+ ·) The /, "$1 ").split(" ");
  while (words.length > 1 && wrapLines(words.join(" "), chars) > 1) words.pop();
  return capWord(words.join(" ").replace(/[,:;\-–—·(]+$/, "").replace(/\s+(at|of|the|and|&)$/i, "").trim(), Math.floor(chars));
}

/** One word longer than the line (a run-together title) is cut to fit, whole letters, never "…". */
function capWord(text: string, chars: number) {
  return text.includes(" ") || text.length <= chars ? text : text.slice(0, chars);
}

function EventRow({ e, w }: { e: EventsData["events"][number]; w: number }) {
  return (
    <div style={{ display: "flex", gap: 12, width: w, height: 92, borderBottom: `${HAIR}px solid ${INK}`, paddingTop: 8 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 48 }}>
        <Label size={13}>{e.weekday}</Label>
        <Text style={{ fontSize: 30, fontWeight: 400, lineHeight: 1.05 }}>{e.day}</Text>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <Text style={{ display: "block", fontSize: 18, fontWeight: 600, lineHeight: 1.15 }}>{twoLines(e.name)}</Text>
        <Text style={{ fontSize: 16, marginTop: 3, whiteSpace: "nowrap" }}>{oneLine(e.where, (w - 60) / 8.6)}</Text>
        <Label size={13} style={{ marginTop: 3 }}>{e.kind}</Label>
      </div>
    </div>
  );
}

export function EventsPage({ data, profile }: { data: EventsData; profile: PanelProfile }) {
  const inner = profile.width - PAD_X * 2;
  const gap = 26;
  const colW = (inner - gap * 2 - HAIR) / 2; // a gap on each side of the divider
  const list = data.events.slice(0, 8);
  const cols = [list.slice(0, 4), list.slice(4, 8)];
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `22px ${PAD_X}px 14px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 10, borderBottom: `${HAIR}px solid ${INK}` }}>
        <Text style={{ fontSize: 38, fontWeight: 400, lineHeight: 1 }}>{data.title}</Text>
        <Label>{data.source}</Label>
      </div>
      {list.length ? (
        <div style={{ display: "flex", gap, flex: 1 }}>
          <div style={{ display: "flex", flexDirection: "column", width: colW }}>
            {cols[0].map((e, i) => (
              <EventRow key={i} e={e} w={colW} />
            ))}
          </div>
          <VRule />
          <div style={{ display: "flex", flexDirection: "column", width: colW }}>
            {cols[1].map((e, i) => (
              <EventRow key={i} e={e} w={colW} />
            ))}
          </div>
        </div>
      ) : (
        <Text style={{ fontSize: 24, fontStyle: "italic", fontWeight: 400, marginTop: 20 }}>A quiet week nearby.</Text>
      )}
    </Page>
  );
}
