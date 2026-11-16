import { fitWords, HAIR, INK, Label, Page, Text, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { IdiomData } from "../types";

const PAD = 36;

/** The phrase as large as fits in two lines (Literata averages ~0.52 em a letter; 0.56 keeps a margin). */
export function idiomSize(idiom: string, inner: number): number {
  for (let size = 60; size > 34; size -= 2) if (wrapLines(idiom, inner / (size * 0.56)) <= 2) return size;
  return 34;
}

/** Lines each block gets so everything fits (whole words only, never "…"). */
export function idiomLines(data: IdiomData, width: number, height: number) {
  const inner = width - PAD * 2;
  const size = idiomSize(data.idiom, inner);
  const head = wrapLines(data.idiom, inner / (size * 0.56));
  const per = { meaning: Math.floor(inner / 14), example: Math.floor(inner / 11.5), origin: Math.floor(inner / 9) };
  const lines = {
    meaning: Math.min(2, wrapLines(data.meaning, per.meaning)),
    example: Math.min(2, wrapLines(data.example, per.example)),
    origin: data.origin ? Math.min(3, wrapLines(data.origin, per.origin)) : 0,
  };
  const used = () => 26 + 30 + 24 + head * size * 1.1 + 20 + lines.meaning * 34 + 14 + lines.example * 29 + (lines.origin ? 18 + 18 + 4 + lines.origin * 22 : 0) + 22;
  for (const k of ["example", "origin", "meaning"] as const) while (used() > height && lines[k] > 1) lines[k]--;
  return { size, head, per, lines, top: Math.max(10, Math.min(24, 24 - (used() - height))) };
}

/** Idiom: the phrase large, its meaning, an example in italics, and where it comes from at the foot. */
export function IdiomPage({ data, profile }: { data: IdiomData; profile: PanelProfile }) {
  const inner = profile.width - PAD * 2;
  const { size, per, lines, top } = idiomLines(data, profile.width, profile.height);
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD}px 22px`, display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Label size={14}>{data.tag ? `Idiom · ${data.tag.label}` : "Idiom"}</Label>
        <Text style={{ fontSize: 16 }}>{data.tag ? `${data.tag.n} of ${data.tag.of} · ${data.clock.shortDate}` : data.clock.shortDate}</Text>
      </div>
      {/* No origin to show: centre the card instead of leaving the foot empty. */}
      {data.origin ? null : <div style={{ flexGrow: 1, display: "flex" }} />}
      <Text style={{ fontSize: size, fontWeight: 400, lineHeight: 1.1, letterSpacing: -0.5, marginTop: top, width: inner }}>{data.idiom}</Text>
      <Text style={{ fontSize: 27, fontWeight: 400, lineHeight: 1.25, marginTop: 20, width: inner }}>{fitWords(data.meaning, per.meaning, lines.meaning)}</Text>
      <Text style={{ fontSize: 22, fontWeight: 400, fontStyle: "italic", lineHeight: 1.3, marginTop: 14, width: inner }}>
        {`“${fitWords(data.example, per.example, lines.example)}”`}
      </Text>
      <div style={{ flexGrow: data.origin ? 1 : 1.4, display: "flex" }} />
      {data.origin ? (
        <div style={{ width: inner, display: "flex", flexDirection: "column", borderTop: `${HAIR}px solid ${INK}`, paddingTop: 10 }}>
          <Label size={13}>Where it comes from</Label>
          <Text style={{ fontSize: 17, lineHeight: 1.3, marginTop: 4, width: inner }}>{fitWords(data.origin, per.origin, lines.origin)}</Text>
        </div>
      ) : null}
    </Page>
  );
}
