"use client";

import { useState, useTransition } from "react";
import chat from "./chat.module.css";
import ui from "./ui.module.css";

export type ThreadReply = { body: string; author: string | null; when: string };
export type ThreadMsg = {
  id: string;
  text: string;
  author?: string | null; // the signed name, when it differs from the person (notes from the old shared link)
  drawing: boolean;
  doodleUrl?: string | null; // owner side: a short-lived signed preview
  when: string;
  seen: string | null; // when the frame first showed it
  replies: ThreadReply[];
};

/**
 * One person's conversation with the frame, oldest first: their notes and the household's replies
 * under each. `side` is whose screen this is: on the family member's phone their notes are "mine",
 * in the app the household's replies are. With `onReply`, every message gets its own Reply.
 */
export function ChatThread({
  messages,
  side,
  personName,
  onReply,
}: {
  messages: ThreadMsg[];
  side: "family" | "owner";
  personName: string;
  onReply?: (noteId: string, text: string) => Promise<{ error?: string }>;
}) {
  const noteSide = side === "family" ? chat.mine : chat.theirs;
  const replySide = side === "family" ? chat.theirs : chat.mine;
  return (
    <div className={chat.thread} aria-live="polite">
      {messages.map((m) => (
        <div key={m.id} style={{ display: "grid", gap: 6 }}>
          <div className={`${chat.msg} ${noteSide}`}>
            {m.doodleUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
              <img className={chat.doodle} src={m.doodleUrl} alt={`Drawing from ${personName}`} width={250} height={150} />
            ) : null}
            {m.text || (!m.doodleUrl && m.drawing) ? <div className={chat.bubble}>{m.text || "A drawing"}</div> : null}
            <span className={chat.meta}>{`${side === "owner" ? `${m.author ?? personName} · ` : ""}${m.when}${m.seen ? ` · on the frame since ${m.seen}` : " · not on the frame yet"}`}</span>
          </div>
          {m.replies.map((r, i) => (
            <div key={i} className={`${chat.msg} ${replySide}`}>
              <div className={chat.bubble}>{r.body}</div>
              <span className={chat.meta}>{`${r.author ?? "Reply"} · ${r.when}`}</span>
            </div>
          ))}
          {onReply ? <ReplyBox noteId={m.id} to={personName} text={m.text || "drawing"} onReply={onReply} /> : null}
        </div>
      ))}
    </div>
  );
}

function ReplyBox({ noteId, to, text, onReply }: { noteId: string; to: string; text: string; onReply: (noteId: string, text: string) => Promise<{ error?: string }> }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!open)
    return (
      <div className={`${chat.msg} ${chat.mine}`}>
        <button type="button" className={ui.btnSmall} onClick={() => setOpen(true)} aria-label={`Reply to ${to}: ${text}`}>
          Reply
        </button>
      </div>
    );
  return (
    <form
      className={chat.replyRow}
      style={{ justifyContent: "flex-end" }}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await onReply(noteId, body);
          if (r.error) return setError(r.error);
          setBody("");
          setOpen(false);
          setError(null);
        });
      }}
    >
      <input className={ui.input} style={{ flex: "1 1 220px", maxWidth: 420 }} value={body} maxLength={140} onChange={(e) => setBody(e.target.value)} placeholder={`Reply to ${to}`} aria-label={`Reply to ${to}`} autoFocus />
      <button type="submit" className={ui.btnSmall} disabled={pending || !body.trim()}>
        {pending ? "Sending…" : "Send"}
      </button>
      <button type="button" className={ui.link} onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error ? (
        <span className={ui.error} role="alert" style={{ flexBasis: "100%", textAlign: "right" }}>
          {error}
        </span>
      ) : null}
    </form>
  );
}
