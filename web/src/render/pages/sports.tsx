import { HAIR, INK, Label, Page, PAPER, Text } from "../components";
import type { PanelProfile } from "../profile";
import type { SportsData } from "../types";

/**
 * Sports (2026-10-07): each followed team's last result, a live game in bold, and the next game.
 * Up to 6 teams in two columns. Words, not team colours: the panel is 1-bit.
 */
const PAD_X = 28;

function ResultBadge({ r }: { r: "W" | "L" | "T" | "" }) {
  if (!r) return null;
  const won = r === "W";
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 24, height: 22, borderRadius: 5, border: `1.5px solid ${INK}`, backgroundColor: won ? INK : PAPER, color: won ? PAPER : INK, fontSize: 16, fontWeight: 600, marginRight: 8 }}>
      {r}
    </div>
  );
}

function TeamCard({ t, w, h }: { t: SportsData["teams"][number]; w: number; h: number }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", width: w, height: h, borderBottom: `${HAIR}px solid ${INK}`, paddingTop: 8 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
        <Text style={{ fontSize: 26, fontWeight: 600, lineHeight: 1 }}>{t.abbr}</Text>
        <Text style={{ fontSize: 16, flex: 1 }}>{t.name}</Text>
        {t.record ? <Text style={{ fontSize: 16 }}>{t.record}</Text> : null}
      </div>
      {t.live ? (
        <div style={{ display: "flex", alignItems: "center", marginTop: 8 }}>
          <div style={{ display: "flex", backgroundColor: INK, color: PAPER, fontSize: 14, fontWeight: 600, padding: "1px 6px", borderRadius: 4, marginRight: 8, letterSpacing: 1 }}>LIVE</div>
          <Text style={{ fontSize: 19, fontWeight: 600, whiteSpace: "nowrap" }}>{t.live}</Text>
        </div>
      ) : t.last ? (
        <div style={{ display: "flex", alignItems: "center", marginTop: 8 }}>
          <ResultBadge r={t.last.result} />
          <Text style={{ fontSize: 18, whiteSpace: "nowrap" }}>{t.last.text}</Text>
        </div>
      ) : null}
      <Text style={{ fontSize: 17, marginTop: 6, whiteSpace: "nowrap" }}>{t.next ?? (t.live || t.last ? "" : "No games scheduled right now")}</Text>
    </div>
  );
}

export function SportsPage({ data, profile }: { data: SportsData; profile: PanelProfile }) {
  const inner = profile.width - PAD_X * 2;
  const teams = data.teams.slice(0, 6);
  const cols = teams.length > 3 ? 2 : 1;
  const rows = Math.ceil(teams.length / cols);
  const gap = 30;
  const w = cols === 2 ? (inner - gap) / 2 : inner;
  const h = Math.min(118, Math.floor((480 - 22 - 64 - 16) / Math.max(rows, 1)));
  const col = (i: number) => teams.filter((_, j) => (cols === 2 ? j % 2 === i : true));
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `22px ${PAD_X}px 16px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 10, borderBottom: `${HAIR}px solid ${INK}` }}>
        <Text style={{ fontSize: 40, fontWeight: 400, lineHeight: 1 }}>Sports</Text>
        <Label>{data.updated}</Label>
      </div>
      <div style={{ display: "flex", gap }}>
        {(cols === 2 ? [0, 1] : [0]).map((c) => (
          <div key={c} style={{ display: "flex", flexDirection: "column", width: w }}>
            {col(c).map((t) => (
              <TeamCard key={t.abbr + t.name} t={t} w={w} h={h} />
            ))}
          </div>
        ))}
      </div>
    </Page>
  );
}
