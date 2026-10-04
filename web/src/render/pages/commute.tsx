import { HAIR, INK, Label, Page, Text } from "../components";
import type { PanelProfile } from "../profile";
import type { CommuteData } from "../types";

const PAD_X = 40;

/** "+6 min traffic", "Light traffic" (within 2 min of the no-traffic time). */
function delay(minutes: number, typical: number) {
  const d = minutes - typical;
  return d >= 3 ? `+${d} min traffic` : "Light traffic";
}

export function CommutePage({ data, profile }: { data: CommuteData; profile: PanelProfile }) {
  const rows = data.rows.slice(0, 3);
  const big = rows.length === 1 ? 88 : rows.length === 2 ? 72 : 60;
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>Commute</Text>
        <Text style={{ fontSize: 16 }}>{`From ${data.from} · Updated ${data.updated}`}</Text>
      </div>
      <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {rows.map((r, i) => (
          <div key={i} style={{ display: "flex", flex: 1, alignItems: "center", borderTop: i ? `${HAIR}px solid ${INK}` : "none", gap: 24 }}>
            <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0, gap: 6 }}>
              <Label size={15}>{r.label}</Label>
              <Text style={{ display: "block", fontSize: 18, lineHeight: 1.3, lineClamp: 2 }}>
                {[r.via ? `via ${r.via}` : null, r.distance].filter(Boolean).join(" · ")}
              </Text>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", flexShrink: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                <Text style={{ fontSize: big, fontWeight: 400, lineHeight: 1, letterSpacing: -1 }}>{String(r.minutes)}</Text>
                <Text style={{ fontSize: 22 }}>min</Text>
              </div>
              <Text style={{ fontSize: 17, marginTop: 4 }}>{delay(r.minutes, r.typical)}</Text>
            </div>
          </div>
        ))}
      </div>
    </Page>
  );
}
