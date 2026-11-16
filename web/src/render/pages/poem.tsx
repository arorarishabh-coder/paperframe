import { HAIR, INK, Page, Text, textWidth } from "../components";
import type { PanelProfile } from "../profile";
import type { PoemData } from "../types";

const PAD = 36;
const TOP = 84; // poem starts below the title line
const BOTTOM = 14;
const GAP = 0.55; // a stanza break, in lines
const INDENT = 26;

/**
 * The poem's size: as large as possible (max 24px) with every line on one line (so the line breaks
 * are the poet's) and everything above the foot. Null when even 16px doesn't fit.
 */
export function poemSize(lines: string[], width: number, height: number): number | null {
  const inner = width - PAD * 2;
  const text = lines.filter((l) => l.trim()).length;
  const gaps = lines.filter((l) => !l.trim()).length;
  const widest = Math.max(...lines.map((l) => textWidth(l.trim()) + (/^\s/.test(l) ? INDENT / 9 : 0)));
  for (let size = 24; size >= 16; size--) {
    const lh = Math.round(size * 1.3);
    if (widest * size * 0.55 <= inner && (text + gaps * GAP) * lh <= height - TOP - BOTTOM) return size;
  }
  return null;
}

/** Title size so the title and poet share one line (24px, down to 20px). */
export function titleSize(title: string, author: string, width: number): number {
  const inner = width - PAD * 2;
  for (const t of [24, 22, 20]) if (textWidth(title) * t * 0.55 + 14 + textWidth(author) * 17 * 0.55 <= inner) return t;
  return 20;
}

/** Poem of the day: title and poet on the top line, the poem in the poet's own line breaks and stanzas. */
export function PoemPage({ data, profile }: { data: PoemData; profile: PanelProfile }) {
  const size = poemSize(data.lines, profile.width, profile.height) ?? 16;
  const lh = Math.round(size * 1.3);
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px ${BOTTOM}px`, position: "relative" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 8 }}>
        <Text style={{ fontSize: titleSize(data.title, data.author, profile.width), fontWeight: 400, fontStyle: "italic", lineHeight: 1.2 }}>{data.title}</Text>
        <Text style={{ fontSize: 17, marginLeft: 14 }}>{data.author}</Text>
      </div>
      <div style={{ position: "absolute", left: PAD, top: TOP, display: "flex", flexDirection: "column" }}>
        {data.lines.map((l, i) =>
          l.trim() ? (
            <Text key={i} style={{ fontSize: size, fontWeight: size >= 24 ? 400 : 500, lineHeight: `${lh}px`, height: lh, paddingLeft: /^\s/.test(l) ? INDENT : 0, whiteSpace: "nowrap" }}>
              {l.trim()}
            </Text>
          ) : (
            <div key={i} style={{ height: Math.round(lh * GAP), display: "flex" }} />
          ),
        )}
      </div>
    </Page>
  );
}
