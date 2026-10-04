import { HAIR, INK, Page, Text } from "../components";
import type { PanelProfile } from "../profile";
import type { RemindersData } from "../types";

const PAD_X = 40;
const COL_HEIGHT = 330; // px available for items in each column (above the "and N more" line)
const CHARS_PER_LINE = 26; // conservative: titles are capped at 70 chars, so at most 3 lines // ~19px Literata in a 340px column

/** Estimated drawn height of one item: 1–2 title lines, the due line, and the gap. */
const itemHeight = (it: { title: string; due: string | null }) => Math.min(3, Math.ceil(it.title.length / CHARS_PER_LINE)) * 23 + (it.due ? 21 : 0) + 14;

/** Greedily fill two columns by height, so long titles never push items off the page. */
function layout(items: { title: string; due: string | null }[]) {
  const cols: (typeof items)[] = [[], []];
  let c = 0;
  let used = 0;
  for (const it of items) {
    const h = itemHeight(it);
    if (used + h > COL_HEIGHT) {
      if (c === 1) break;
      c = 1;
      used = 0;
    }
    cols[c].push(it);
    used += h;
  }
  return cols;
}

const titleSize = (name: string) => (name.length <= 16 ? 42 : name.length <= 26 ? 34 : 28);

/** An open reminder: an empty tick box, the title, and when it's due (if it is). */
function Item({ title, due }: { title: string; due: string | null }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0 }}>
      <div style={{ display: "flex", width: 16, height: 16, marginTop: 4, border: `2px solid ${INK}`, flexShrink: 0 }} />
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0, flex: 1 }}>
        <Text style={{ display: "block", fontSize: 19, lineHeight: 1.2, lineClamp: 3 }}>{title}</Text>
        {due ? <Text style={{ fontSize: 16, marginTop: 2 }}>{due}</Text> : null}
      </div>
    </div>
  );
}

export function RemindersPage({ data, profile }: { data: RemindersData; profile: PanelProfile }) {
  const cols = layout(data.items);
  const more = data.items.length - cols[0].length - cols[1].length;
  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: titleSize(data.list), fontWeight: 400, lineHeight: 1 }}>{data.list}</Text>
        <Text style={{ fontSize: 16 }}>{`${data.items.length} to do · Updated ${data.updated}`}</Text>
      </div>
      {data.items.length ? (
        <div style={{ display: "flex", gap: 36, marginTop: 18, flex: 1 }}>
          {cols.map((col, ci) => (
            <div key={ci} style={{ display: "flex", flexDirection: "column", flex: 1, gap: 14, minWidth: 0 }}>
              {col.map((it, i) => (
                <Item key={i} title={it.title} due={it.due} />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 26, fontStyle: "italic", fontWeight: 400 }}>All done</Text>
        </div>
      )}
      {more > 0 ? <Text style={{ fontSize: 16, marginTop: 8 }}>{`and ${more} more on your iPhone`}</Text> : null}
    </Page>
  );
}
