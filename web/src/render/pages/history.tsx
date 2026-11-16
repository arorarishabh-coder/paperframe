import { HAIR, INK, Label, Page, Text, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { HistoryData } from "../types";

const PAD = 36;
const ROOM = 232; // height for the event text, between the year and the credit

/** The largest text size at which the whole event fits (never cut: a half-sentence of history misleads). */
export function historySize(text: string, inner: number): { size: number; lines: number } {
  for (const size of [34, 31, 28, 25, 22, 20, 18]) {
    const lines = wrapLines(text, inner / (size * 0.58));
    if (lines * size * 1.3 <= ROOM) return { size, lines };
  }
  return { size: 18, lines: wrapLines(text, inner / (18 * 0.58)) };
}

const ago = (n: number) => (n <= 0 ? "this year" : n === 1 ? "1 year ago" : `${n.toLocaleString("en-US")} years ago`);

/** On this day: the year large, how long ago, the event, and the Wikipedia credit (CC BY-SA). */
export function HistoryPage({ data, profile }: { data: HistoryData; profile: PanelProfile }) {
  const inner = profile.width - PAD * 2;
  const { size } = historySize(data.text, inner);
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px 20px`, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Label size={14}>{`On this day · ${data.clock.shortDate}`}</Label>
        <Text style={{ fontSize: 16 }}>{data.of > 1 ? `${data.n} of ${data.of}` : ""}</Text>
      </div>
      <div style={{ display: "flex", alignItems: "baseline", marginTop: 18 }}>
        <Text style={{ fontSize: 88, fontWeight: 300, lineHeight: 1, letterSpacing: -2 }}>{data.year < 0 ? `${-data.year} BC` : String(data.year)}</Text>
        <Text style={{ fontSize: 22, fontWeight: 400, fontStyle: "italic", marginLeft: 18 }}>{ago(data.yearsAgo)}</Text>
      </div>
      <Text style={{ fontSize: size, fontWeight: 400, lineHeight: 1.3, marginTop: 20, width: inner }}>{data.text}</Text>
      <div style={{ flexGrow: 1, display: "flex" }} />
      <Text style={{ fontSize: 16 }}>From Wikipedia’s “On this day” · CC BY-SA</Text>
    </Page>
  );
}
