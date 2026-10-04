/* eslint-disable @next/next/no-img-element -- satori renders plain <img>, next/image does not apply */
import { HAIR, INK, Label, Page, PAPER, patternDefs, Text } from "../components";
import type { PanelProfile } from "../profile";

const PAD_X = 36;
const COL_PAD = 16;
const BODY_SIZE = 16;
const BODY_LH = 1.3;
const BODY_LINES = 7;

export function newsImageBox(profile: PanelProfile) {
  const colW = Math.floor((profile.width - PAD_X * 2) / 3);
  return { width: colW - COL_PAD * 2, height: 112 };
}

export type BriefingStory = { kicker: string; title: string; body: string; imageUri?: string };

/** Stand-in when a feed item has no image: dotted panel with the section initial. */
function NoImage({ width, height, kicker }: { width: number; height: number; kicker: string }) {
  return (
    <div style={{ display: "flex", position: "relative", width, height, alignItems: "center", justifyContent: "center" }}>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} style={{ position: "absolute", left: 0, top: 0 }}>
        {patternDefs()}
        <rect x={0} y={0} width={width} height={height} fill="url(#dots)" />
      </svg>
      <div
        style={{
          display: "flex",
          width: 64,
          height: 64,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: PAPER,
          border: `${HAIR}px solid ${INK}`,
          fontSize: 40,
        }}
      >
        {kicker.charAt(0).toUpperCase()}
      </div>
    </div>
  );
}

export function NewsPage({
  stories,
  shortDate,
  edition,
  profile,
}: {
  stories: BriefingStory[];
  shortDate: string;
  edition: string;
  profile: PanelProfile;
}) {
  const box = newsImageBox(profile);

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "baseline",
          borderBottom: `${HAIR}px solid ${INK}`,
          paddingBottom: 10,
        }}
      >
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>The Briefing</Text>
        <Text style={{ fontSize: 16 }}>{`${shortDate} · ${edition}`}</Text>
      </div>

      {stories.length === 0 ? (
        <div style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8 }}>
          <Text style={{ fontSize: 26, fontStyle: "italic", fontWeight: 400 }}>No stories yet</Text>
          <Text style={{ fontSize: 16 }}>Headlines arrive with the next news update.</Text>
        </div>
      ) : null}
      <div style={{ display: stories.length ? "flex" : "none", flex: 1, marginTop: 16 }}>
        {stories.slice(0, 3).map((s, i) => (
          <div
            key={i}
            style={{
              display: "flex",
              flexDirection: "column",
              flex: 1,
              padding: `0 ${COL_PAD}px`,
              borderLeft: i ? `${HAIR}px solid ${INK}` : `${HAIR}px solid transparent`,
            }}
          >
            {s.imageUri ? (
              <img alt="" src={s.imageUri} width={box.width} height={box.height} style={{ display: "flex" }} />
            ) : (
              <NoImage width={box.width} height={box.height} kicker={s.kicker} />
            )}
            <Label size={13} style={{ marginTop: 8 }}>{s.kicker}</Label>
            <Text style={{ display: "block", fontSize: 19, fontWeight: 600, lineHeight: 1.15, marginTop: 4, lineClamp: 3 }}>{s.title}</Text>
            <Text
              style={{
                fontSize: BODY_SIZE,
                lineHeight: BODY_LH,
                marginTop: 6,
                display: "block",
                lineClamp: BODY_LINES,
              }}
            >
              {s.body}
            </Text>
          </div>
        ))}
      </div>
    </Page>
  );
}
