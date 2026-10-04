import { fitWords, HAIR, INK, Page, Text, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { NotesData } from "../types";

const PAD_X = 36;
const HEAD = 26 + 42 + 10 + HAIR + 14; // top padding, title, rule gap, rule, gap
const CELL_PAD = 18;
const ASPECT = 5 / 3; // drawings are made on a 5:3 pad

/** Fewer, shorter notes get bigger type; the crisp-text floor (16px) still applies. */
function noteSize(count: number, longest: number) {
  if (count === 1) return longest <= 40 ? 44 : longest <= 90 ? 34 : 28;
  if (count === 2) return longest <= 50 ? 30 : longest <= 100 ? 24 : 21;
  return longest <= 50 ? 22 : longest <= 100 ? 19 : 17;
}

type Note = NotesData["notes"][number];

/** A drawing scaled to fit what's left of its cell after the caption and byline. */
function Doodle({ src, w, h }: { src: string; w: number; h: number }) {
  const width = Math.floor(Math.min(w, h * ASPECT));
  const height = Math.floor(width / ASPECT);
  // eslint-disable-next-line @next/next/no-img-element -- satori draws <img>
  return <img src={src} width={width} height={height} style={{ width, height }} alt="" />;
}

function NoteCell({ note, size, align, w, h }: { note: Note; size: number; align: "center" | "flex-start"; w: number; h: number }) {
  if (note.doodle) {
    // Drawing first; the caption (whole words, no "…") and byline underneath, sized before the drawing.
    const inner = w - CELL_PAD * 2;
    const big = h > 250;
    const cap = big ? 22 : 16;
    const perLine = (size: number) => Math.floor(inner / (size * 0.58)); // conservative: never run into the byline
    const caption = note.body ? fitWords(note.body, perLine(cap), 2) : "";
    const capH = caption ? wrapLines(caption, perLine(cap)) * cap * 1.25 + 6 : 0;
    const byH = wrapLines(note.byline, perLine(16)) * 20 + 6;
    return (
      <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", alignItems: "center", padding: `0 ${CELL_PAD}px`, minWidth: 0 }}>
        <Doodle src={note.doodle} w={inner} h={h - capH - byH - 4} />
        {caption ? <Text style={{ display: "block", fontSize: cap, lineHeight: 1.25, marginTop: 6, textAlign: "center", wordBreak: "break-word", lineClamp: 2, ...(cap >= 20 ? { fontStyle: "italic", fontWeight: 400 } : {}) }}>{caption}</Text> : null}
        <Text style={{ display: "block", fontSize: 16, lineHeight: 1.25, marginTop: 6, textAlign: "center" }}>{note.byline}</Text>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", alignItems: align, padding: `0 ${CELL_PAD}px`, minWidth: 0 }}>
      <Text style={{ display: "block", fontSize: size, lineHeight: 1.25, textAlign: align === "center" ? "center" : "left", lineClamp: size >= 34 ? 4 : 5 }}>{note.body}</Text>
      <Text style={{ fontSize: 16, marginTop: 10 }}>{note.byline}</Text>
    </div>
  );
}

export function NotesPage({ data, profile }: { data: NotesData; profile: PanelProfile }) {
  const notes = data.notes.slice(0, 4);
  const texts = notes.filter((n) => !n.doodle);
  const size = noteSize(notes.length, Math.max(0, ...texts.map((n) => n.body.length)));
  const rows = notes.length <= 2 ? [notes] : [notes.slice(0, 2), notes.slice(2, 4)];
  const areaH = profile.height - HEAD - 22;
  const rowH = rows.length > 1 ? (areaH - 24 - HAIR) / 2 : areaH;

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Notes</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: 14 }}>
        {rows.map((row, r) => {
          const cellW = (profile.width - PAD_X * 2 - (row.length - 1) * HAIR) / row.length;
          return (
            <div key={r} style={{ display: "flex", flex: 1, borderTop: r ? `${HAIR}px solid ${INK}` : "none", paddingTop: r ? 12 : 0, paddingBottom: r === 0 && rows.length > 1 ? 12 : 0 }}>
              {row.map((n, i) => (
                <div key={i} style={{ display: "flex", flex: 1, minWidth: 0, borderLeft: i ? `${HAIR}px solid ${INK}` : "none" }}>
                  <NoteCell note={n} size={size} align={notes.length === 1 ? "center" : "flex-start"} w={cellW} h={rowH} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </Page>
  );
}
