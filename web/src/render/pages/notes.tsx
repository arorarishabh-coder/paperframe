import { HAIR, INK, Page, Text } from "../components";
import type { PanelProfile } from "../profile";
import type { NotesData } from "../types";

const PAD_X = 36;

/** Fewer, shorter notes get bigger type; the crisp-text floor (16px) still applies. */
function noteSize(count: number, longest: number) {
  if (count === 1) return longest <= 40 ? 44 : longest <= 90 ? 34 : 28;
  if (count === 2) return longest <= 50 ? 30 : longest <= 100 ? 24 : 21;
  return longest <= 50 ? 22 : longest <= 100 ? 19 : 17;
}

function Note({ body, byline, size, align }: { body: string; byline: string; size: number; align: "center" | "flex-start" }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center", alignItems: align, padding: "0 18px", minWidth: 0 }}>
      <Text style={{ display: "block", fontSize: size, lineHeight: 1.25, textAlign: align === "center" ? "center" : "left", lineClamp: size >= 34 ? 4 : 5 }}>{body}</Text>
      <Text style={{ fontSize: 16, marginTop: 10 }}>{byline}</Text>
    </div>
  );
}

export function NotesPage({ data, profile }: { data: NotesData; profile: PanelProfile }) {
  const notes = data.notes.slice(0, 4);
  const size = noteSize(notes.length, Math.max(0, ...notes.map((n) => n.body.length)));
  const rows = notes.length <= 2 ? [notes] : [notes.slice(0, 2), notes.slice(2, 4)];

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Notes</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1, marginTop: 14 }}>
        {rows.map((row, r) => (
          <div key={r} style={{ display: "flex", flex: 1, borderTop: r ? `${HAIR}px solid ${INK}` : "none", paddingTop: r ? 12 : 0, paddingBottom: r === 0 && rows.length > 1 ? 12 : 0 }}>
            {row.map((n, i) => (
              <div key={i} style={{ display: "flex", flex: 1, minWidth: 0, borderLeft: i ? `${HAIR}px solid ${INK}` : "none" }}>
                <Note body={n.body} byline={n.byline} size={size} align={notes.length === 1 ? "center" : "flex-start"} />
              </div>
            ))}
          </div>
        ))}
      </div>
    </Page>
  );
}
