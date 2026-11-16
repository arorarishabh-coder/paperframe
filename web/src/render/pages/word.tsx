import { fitWords, HAIR, INK, Label, Page, Text, textWidth, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { WordData } from "../types";

const PAD = 36;

/** The word's size: as large as fits on one line (Literata lowercase averages ~0.52 em). */
export function wordSize(word: string, inner: number): number {
  return Math.min(96, Math.floor(inner / (textWidth(word) * 0.56)));
}

/**
 * Word of the day: the word large, part of speech and how to say it, the meaning, an example in
 * italics, and its origin at the foot. Text is cut at whole words, never with "…".
 */
/** Lines each block gets so everything fits above the foot (never "…": whole words only). */
export function wordLines(data: WordData, width: number, height: number) {
  const inner = width - PAD * 2;
  const size = wordSize(data.word, inner);
  const per = { meaning: Math.floor(inner / 14.5), example: Math.floor(inner / 11.5), origin: Math.floor(inner / 9) };
  const lines = {
    meaning: Math.min(2, wrapLines(data.meaning, per.meaning)),
    example: Math.min(2, wrapLines(data.example, per.example)),
    origin: data.origin ? Math.min(2, wrapLines(data.origin, per.origin)) : 0,
  };
  const used = () => 26 + 30 + 28 + size + 12 + 28 + 22 + lines.meaning * 35 + 16 + lines.example * 29 + (lines.origin ? 18 + 18 + 4 + lines.origin * 22 : 0) + 22;
  // Over budget: the example gives up its second line first, then the origin, then the meaning.
  for (const k of ["example", "origin", "meaning"] as const) if (used() > height && lines[k] > 1) lines[k] = 1;
  return { size, per, lines, top: Math.max(14, Math.min(34, 34 - (used() - height))) };
}

/**
 * Word of the day: the word large, part of speech and how to say it, the meaning, an example in
 * italics, and its origin at the foot. Text is cut at whole words, never with "…".
 */
export function WordPage({ data, profile }: { data: WordData; profile: PanelProfile }) {
  const inner = profile.width - PAD * 2;
  const { size, per, lines, top } = wordLines(data, profile.width, profile.height);
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px 22px`, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Label size={14}>Word of the day</Label>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      <Text style={{ fontSize: size, fontWeight: 400, lineHeight: 1, letterSpacing: -1, marginTop: top }}>{data.word}</Text>
      <div style={{ display: "flex", alignItems: "baseline", marginTop: 12 }}>
        <Text style={{ fontSize: 22, fontWeight: 400, fontStyle: "italic" }}>{data.pos}</Text>
        <Text style={{ fontSize: 20, marginLeft: 14 }}>{data.say}</Text>
      </div>
      <Text style={{ fontSize: 28, fontWeight: 400, lineHeight: 1.25, marginTop: 22, width: inner }}>{fitWords(data.meaning, per.meaning, lines.meaning)}</Text>
      <Text style={{ fontSize: 22, fontWeight: 400, fontStyle: "italic", lineHeight: 1.3, marginTop: 16, width: inner }}>
        {`“${fitWords(data.example, per.example, lines.example)}”`}
      </Text>
      <div style={{ flexGrow: 1, display: "flex" }} />
      {data.origin ? (
        <div style={{ width: inner, display: "flex", flexDirection: "column", borderTop: `${HAIR}px solid ${INK}`, paddingTop: 10 }}>
          <Label size={13}>Origin</Label>
          <Text style={{ fontSize: 17, lineHeight: 1.3, marginTop: 4, width: inner }}>{fitWords(data.origin, per.origin, lines.origin)}</Text>
        </div>
      ) : null}
    </Page>
  );
}
