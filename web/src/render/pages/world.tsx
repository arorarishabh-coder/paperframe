import { fitWords, HAIR, INK, Label, Page, Text } from "../components";
import type { PanelProfile } from "../profile";
import type { WorldData } from "../types";
import { worldGrid, worldLayout } from "../world-layout";

/**
 * World Clock: up to six places, each with its time (redrawn by the frame every minute, in that
 * place's zone), its date, and how far ahead or behind home it is. Cells share hairline rules.
 */
export function WorldPage({ data, profile }: { data: WorldData; profile: PanelProfile }) {
  const places = data.places.slice(0, 6);
  const cells = worldLayout(places.length, profile.width);
  const { cols, rows } = worldGrid(places.length);

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: "26px 36px 22px", position: "relative" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>World Clock</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      {/* hairlines between cells */}
      {Array.from({ length: cols - 1 }, (_, i) => (
        <div key={`v${i}`} style={{ position: "absolute", left: cells[i + 1].x, top: cells[0].y + 14, width: HAIR, height: cells[0].h * rows - 28, backgroundColor: INK }} />
      ))}
      {rows > 1 ? <div style={{ position: "absolute", left: 36 + 14, top: cells[cols].y, width: profile.width - 72 - 28, height: HAIR, backgroundColor: INK }} /> : null}
      {places.map((p, i) => {
        const c = cells[i];
        return (
          <div key={i} style={{ position: "absolute", left: c.x, top: c.y, width: c.w, height: c.h, display: "flex", flexDirection: "column" }}>
            <div style={{ position: "absolute", left: 0, top: c.timeTop - c.y - 30, width: c.w, display: "flex", justifyContent: "center" }}>
              <Label size={14}>{fitWords(p.label, Math.floor(c.w / 11), 1)}</Label>
            </div>
            <div style={{ position: "absolute", left: 0, top: c.timeTop - c.y, width: c.w, display: "flex", justifyContent: "center", alignItems: "baseline" }}>
              <Text style={{ fontSize: c.size, fontWeight: 500, lineHeight: 1, letterSpacing: c.size >= 90 ? -2 : -1 }}>{p.time}</Text>
              <Text style={{ fontSize: c.ampmSize, marginLeft: Math.round(c.size * 0.06) }}>{p.ampm}</Text>
            </div>
            <div style={{ position: "absolute", left: 0, top: c.timeTop - c.y + c.size + 10, width: c.w, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <Text style={{ fontSize: c.size >= 90 ? 20 : 17 }}>{p.date}</Text>
              <Text style={{ fontSize: 16, marginTop: 4 }}>{p.offset}</Text>
            </div>
          </div>
        );
      })}
    </Page>
  );
}
