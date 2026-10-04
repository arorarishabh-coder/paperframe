import { fitWords, HAIR, INK, Label, Page, Text, textWidth, VRule, wrapLines } from "../components";
import type { PanelProfile } from "../profile";
import type { DayData } from "../types";

const PAD_X = 36;
const GAP = 28;
const COL_HEIGHT = 330; // rows under the header, above the footer line
const TITLE_CHARS = 21; // conservative chars per line, 19px title in a column
const TASK_CHARS = 28; // conservative chars per line, 19px task text beside its box (~32 fit)

type Ev = DayData["today"][number];
type Task = NonNullable<DayData["mail"]>["tasks"][number];
const timeLines = (t: string) => (t.startsWith("Until ") ? 2 : 1); // "Until 12:30 PM" takes two lines at 86px
const evHeight = (e: Ev) => Math.max(Math.min(2, wrapLines(e.title, TITLE_CHARS)) * 23 + (e.location ? 20 : 0), timeLines(e.time) * 21) + 10;
const taskHeight = (t: Task) => Math.min(2, wrapLines(t.task, TASK_CHARS)) * 23 + 20 + 12;

/** Fill in order by height; stop at the first row that doesn't fit and count the rest. */

/** "Until 12:30 PM" goes on two deliberate lines ("Until" / "12:30 PM"); other times on one. */
function TimeCell({ time }: { time: string }) {
  const until = time.startsWith("Until ") ? time.slice(6) : null;
  return (
    <div style={{ display: "flex", flexDirection: "column", width: 86, flexShrink: 0 }}>
      <Text style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.2 }}>{until ? "Until" : time}</Text>
      {until ? <Text style={{ fontSize: 17, fontWeight: 600, lineHeight: 1.2 }}>{until}</Text> : null}
    </div>
  );
}

function fit<T>(rows: T[], height: (r: T) => number, budget: number) {
  const shown: T[] = [];
  let used = 0;
  for (const r of rows) {
    if (used + height(r) > budget) break;
    shown.push(r);
    used += height(r);
  }
  return { shown, more: rows.length - shown.length, used };
}

function EventRow({ e }: { e: Ev }) {
  return (
    <div style={{ display: "flex", gap: 12, marginTop: 8 }}>
      <TimeCell time={e.time} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <Text style={{ display: "block", fontSize: 19, lineHeight: 1.2, lineClamp: 2, wordBreak: "break-word" }}>{fitWords(e.title, TITLE_CHARS, 2)}</Text>
        {e.location ? <Text style={{ display: "block", fontSize: 16, marginTop: 2, lineClamp: 1, wordBreak: "break-word" }}>{fitWords(e.location, 26, 1)}</Text> : null}
      </div>
    </div>
  );
}

// Satori hangs on a fragment that holds a mapped list: right-column blocks are plain columns.

/** "Sender · due Fri" on one line: the due date always stays; a long sender shortens to whole words. */
function taskMeta(t: Task) {
  const due = t.due ? ` · due ${t.due}` : "";
  const from = fitWords(t.from, Math.max(8, 30 - textWidth(due)), 1);
  return `${from}${due}`;
}

/** A to-do with an empty box, like a paper list: the task, then who asked and when it's due. */
function TaskRow({ t }: { t: Task }) {
  return (
    <div style={{ display: "flex", gap: 12, marginTop: 10 }}>
      <div style={{ display: "flex", width: 15, height: 15, marginTop: 4, border: `2px solid ${INK}`, flexShrink: 0 }} />
      <div style={{ display: "flex", flexDirection: "column", flex: 1, minWidth: 0 }}>
        <Text style={{ display: "block", fontSize: 19, lineHeight: 1.2, lineClamp: 2, wordBreak: "break-word" }}>{fitWords(t.task, TASK_CHARS, 2)}</Text>
        <Text style={{ display: "block", fontSize: 16, marginTop: 2, lineClamp: 1, wordBreak: "break-word" }}>{taskMeta(t)}</Text>
      </div>
    </div>
  );
}

/**
 * My Day (user ask 2026-10-04: one screen with calendar events and the AI email summary). Left:
 * today's events. Right: the to-dos Claude found in recent email, or, without email tasks, what's
 * coming up next. Every column stops at what fits and says how many more.
 */
export function DayPage({ data, profile }: { data: DayData; profile: PanelProfile }) {
  const colW = (profile.width - PAD_X * 2 - GAP * 2 - HAIR) / 2;
  const today = fit(data.today, evHeight, COL_HEIGHT - 22);
  const tasks = data.mail ? fit(data.mail.tasks, taskHeight, COL_HEIGHT - 22) : null;
  const next = !data.mail && data.next ? fit(data.next.events, evHeight, COL_HEIGHT - 22) : null;

  return (
    <Page width={profile.width} height={profile.height} style={{ padding: `26px ${PAD_X}px 22px` }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: `${HAIR}px solid ${INK}`, paddingBottom: 10 }}>
        <Text style={{ fontSize: 42, fontWeight: 400, lineHeight: 1 }}>My Day</Text>
        <Text style={{ fontSize: 16 }}>{data.clock.shortDate}</Text>
      </div>
      <div style={{ display: "flex", flex: 1, gap: GAP, marginTop: 16 }}>
        <div style={{ display: "flex", flexDirection: "column", width: colW }}>
          <Label size={14}>Today</Label>
          {today.shown.length ? (
            today.shown.map((e, i) => <EventRow key={i} e={e} />)
          ) : (
            <Text style={{ fontSize: 22, fontStyle: "italic", fontWeight: 400, marginTop: 8 }}>Nothing on the calendar</Text>
          )}
          {today.more ? <Text style={{ fontSize: 16, marginTop: "auto" }}>{`and ${today.more} more today`}</Text> : null}
        </div>
        <VRule />
        <div style={{ display: "flex", flexDirection: "column", width: colW }}>
          {data.mail && tasks ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <Label size={14}>From your email</Label>
              {tasks.shown.length ? (
                tasks.shown.map((t, i) => <TaskRow key={i} t={t} />)
              ) : (
                <Text style={{ fontSize: 22, fontStyle: "italic", fontWeight: 400, marginTop: 8 }}>Nothing needs you</Text>
              )}
              <Text style={{ fontSize: 16, marginTop: "auto" }}>{[tasks.more ? `and ${tasks.more} more` : null, data.mail.note].filter(Boolean).join(" · ")}</Text>
            </div>
          ) : data.next && next ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <Label size={14}>{data.next.label}</Label>
              {next.shown.map((e, i) => (
                <EventRow key={i} e={e} />
              ))}
              {next.more ? <Text style={{ fontSize: 16, marginTop: "auto" }}>{`and ${next.more} more`}</Text> : null}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
              <Label size={14}>Coming up</Label>
              <Text style={{ fontSize: 22, fontStyle: "italic", fontWeight: 400, marginTop: 8 }}>A quiet week ahead</Text>
            </div>
          )}
        </div>
      </div>
    </Page>
  );
}
