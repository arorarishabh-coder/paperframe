import { INK, Page, PAPER } from "../components";
import type { PanelProfile } from "../profile";
import { STORY_SW, STORY_VB } from "../story/parts";
import { storyById } from "../story";
import type { StoryData } from "../types";

/**
 * A picture-book page: the picture across the top, one or two big lines underneath (34 px; the
 * cover's title 46 px), the join-in line in italics. No clock, no margins chrome: just the book.
 */
const ART_H = 340;

export function StoryPage({ data, profile }: { data: StoryData; profile: PanelProfile }) {
  const story = storyById(data.storyId);
  const p = story?.pages[data.page];
  if (!story || !p) return <Page width={profile.width} height={profile.height}>{null}</Page>;
  return (
    <Page width={profile.width} height={profile.height} style={{ position: "relative" }}>
      <svg width={profile.width} height={ART_H} viewBox={`0 0 ${STORY_VB.w} ${STORY_VB.h}`} style={{ marginTop: 6 }}>
        <defs>
          <pattern id="dots" width="2.5" height="2.5" patternUnits="userSpaceOnUse">
            <rect width="0.6" height="0.6" fill={INK} />
          </pattern>
          <pattern id="hatch" width="3" height="3" patternUnits="userSpaceOnUse">
            <path d="M0 3 L3 0" stroke={INK} strokeWidth={0.6} />
          </pattern>
        </defs>
        <rect width={STORY_VB.w} height={STORY_VB.h} fill={PAPER} />
        <g fill="none" stroke={INK} strokeWidth={STORY_SW} strokeLinecap="round" strokeLinejoin="round">
          {p.art}
        </g>
      </svg>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flex: 1, paddingBottom: 10 }}>
        {p.text.map((t) => (
          <div key={t} style={{ display: "flex", fontSize: p.cover ? 46 : 34, fontWeight: p.cover ? 400 : 500, lineHeight: 1.18, letterSpacing: p.cover ? -0.5 : 0 }}>
            {t}
          </div>
        ))}
        {p.refrain ? <div style={{ display: "flex", fontSize: 32, fontStyle: "italic", fontWeight: 400, marginTop: 4 }}>{p.refrain}</div> : null}
      </div>
      {p.cover ? null : <div style={{ display: "flex", position: "absolute", right: 16, bottom: 8, fontSize: 16 }}>{`${data.page} / ${story.pages.length - 1}`}</div>}
    </Page>
  );
}
