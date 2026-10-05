"use client";

import { useRef, useState, useTransition } from "react";
import { AUTHOR_MAX, NOTE_LIFETIMES, NOTE_MAX } from "@/lib/notes-text";
import { addNote, deleteNote, makeFamilyLink, removeNote, replyToNote, saveNote, showAgain, turnOffFamilyLink } from "./actions";
import { DoodlePad, ModeSwitch, type DoodlePadHandle } from "../doodle-pad";
import ui from "../ui.module.css";

export type NoteRow = {
  id: string;
  body: string;
  author: string | null;
  viaLink: boolean;
  when: string;
  expires: string | null;
  saved: boolean;
  doodle: string | null; // signed preview URL
  hasDoodle: boolean;
  seen: string | null; // when the frame first showed it
  replies: { body: string; author: string | null; when: string }[];
};

export function NotesBoard({ notes, history, defaultAuthor, hasLink }: { notes: NoteRow[]; history: NoteRow[]; defaultAuthor: string; hasLink: boolean }) {
  const [mode, setMode] = useState<"write" | "draw">("write");
  const [body, setBody] = useState("");
  const [author, setAuthor] = useState(defaultAuthor);
  const [lifetime, setLifetime] = useState<string>("1w");
  const [blank, setBlank] = useState(true);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const pad = useRef<DoodlePadHandle>(null);
  const drawing = mode === "draw";

  function post(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await addNote({ body, author, lifetime, doodle: drawing ? pad.current?.png() : null });
      if (r.error) return setMsg({ error: r.error });
      setBody("");
      pad.current?.clear();
      setMsg({ ok: "Posted. Your frame shows it within a minute." });
    });
  }

  return (
    <>
      <section className={ui.card} aria-labelledby="new-note-h">
        <div className={ui.cardHead}>
          <h2 className={ui.cardTitle} id="new-note-h">
            New note
          </h2>
          <ModeSwitch mode={mode} setMode={setMode} />
        </div>
        <form onSubmit={post} style={{ display: "grid", gap: 14 }}>
          <div hidden={!drawing}>
            <DoodlePad ref={pad} onChange={setBlank} />
          </div>
          <div className={ui.field}>
            <label className={ui.fieldLabel} htmlFor="note-body">
              {drawing ? "Caption (optional)" : "Note"}
            </label>
            <textarea
              id="note-body"
              className={ui.textarea}
              value={body}
              maxLength={NOTE_MAX}
              onChange={(e) => setBody(e.target.value)}
              placeholder={drawing ? "Happy birthday!" : "Dinner at 7, leftovers in the fridge"}
              aria-describedby="note-count"
              required={!drawing}
              rows={drawing ? 2 : undefined}
            />
            <span id="note-count" className={ui.fine}>
              {body.length}/{NOTE_MAX} · emoji aren&apos;t shown on the frame
            </span>
          </div>
          <div className={ui.grid2}>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>From</span>
              <input className={ui.input} value={author} maxLength={AUTHOR_MAX} onChange={(e) => setAuthor(e.target.value)} placeholder="Your name" />
            </label>
            <label className={ui.field}>
              <span className={ui.fieldLabel}>Keep it up for</span>
              <select className={ui.select} value={lifetime} onChange={(e) => setLifetime(e.target.value)}>
                {NOTE_LIFETIMES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={ui.row}>
            <button type="submit" className={ui.btn} disabled={pending || (drawing ? blank && !body.trim() : !body.trim())}>
              {pending ? "Posting…" : "Post to frame"}
            </button>
            {msg?.ok ? (
              <span className={ui.ok} role="status">
                {msg.ok}
              </span>
            ) : null}
            {msg?.error ? (
              <span className={ui.error} role="alert">
                {msg.error}
              </span>
            ) : null}
          </div>
        </form>
      </section>

      <section className={ui.card} aria-labelledby="notes-h">
        <h2 className={ui.cardTitle} id="notes-h">
          On the frame
        </h2>
        {notes.length ? (
          <ul className={ui.list}>
            {notes.map((n, i) => (
              <NoteItem key={n.id} note={n} shown={i < 4} />
            ))}
          </ul>
        ) : (
          <p className={ui.help}>No notes yet. The Notes page stays off the frame until there is one.</p>
        )}
      </section>

      <section className={ui.card} aria-labelledby="history-h">
        <h2 className={ui.cardTitle} id="history-h">
          History
        </h2>
        <p className={ui.help}>Notes and drawings that have left the frame. Saved ones are kept for good; the rest for 90 days.</p>
        {history.length ? (
          <ul className={ui.list} aria-label="Past notes">
            {history.map((n) => (
              <PastItem key={n.id} note={n} />
            ))}
          </ul>
        ) : (
          <p className={ui.fine}>Nothing here yet.</p>
        )}
      </section>

      <FamilyLink hasLink={hasLink} />
    </>
  );
}

/** Seen receipt + replies + a reply box: two-way notes without a button on the frame. */
function Conversation({ note, past = false }: { note: NoteRow; past?: boolean }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div style={{ display: "grid", gap: 4 }}>
      {note.seen ? <span className={ui.fine}>{`On the frame since ${note.seen}`}</span> : past ? null : <span className={ui.fine}>Not on the frame yet</span>}
      {note.replies.map((r, i) => (
        <span key={i} style={{ borderLeft: "2px solid var(--rule)", paddingLeft: 8 }}>
          <span className={ui.fine}>{`${r.author ?? "Reply"} · ${r.when}: `}</span>
          {r.body}
        </span>
      ))}
      {open ? (
        <form
          className={ui.row}
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await replyToNote(note.id, text);
              if (r.error) return setError(r.error);
              setText("");
              setOpen(false);
              setError(null);
            });
          }}
        >
          <input className={ui.input} style={{ flex: "1 1 220px" }} value={text} maxLength={140} onChange={(e) => setText(e.target.value)} placeholder="Thanks! See you Sunday" aria-label={`Reply to ${note.author ?? "this note"}`} autoFocus />
          <button type="submit" className={ui.btnSmall} disabled={pending || !text.trim()}>
            {pending ? "Sending…" : "Send reply"}
          </button>
        </form>
      ) : (
        note.viaLink ? (
          <button type="button" className={ui.link} style={{ justifySelf: "start" }} onClick={() => setOpen(true)} aria-label={`Reply to ${note.author ?? "this note"}: ${note.body || "drawing"}`}>
            Reply
          </button>
        ) : null
      )}
      {error ? (
        <span className={ui.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function NoteBody({ note }: { note: NoteRow }) {
  return (
    <>
      {note.hasDoodle ? (
        note.doodle ? (
          // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
          <img src={note.doodle} alt={`Drawing${note.author ? ` from ${note.author}` : ""}`} width={250} height={150} style={{ width: "100%", maxWidth: 250, height: "auto", border: "1px solid var(--rule)", borderRadius: 4, background: "#fff" }} />
        ) : (
          <span className={ui.fine}>(drawing)</span>
        )
      ) : null}
      {note.body ? <span style={{ overflowWrap: "anywhere" }}>{note.body}</span> : null}
    </>
  );
}

function NoteItem({ note, shown }: { note: NoteRow; shown: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = note.body || "drawing";
  return (
    <li className={ui.listRow}>
      <div style={{ display: "grid", gap: 4, minWidth: 0, flex: 1 }}>
        <NoteBody note={note} />
        <span className={ui.fine}>
          {[note.author, note.when, note.viaLink ? "via family link" : null, note.expires ? `until ${note.expires}` : null, shown ? null : "not shown (older than the newest four)"]
            .filter(Boolean)
            .join(" · ")}
        </span>
        <Conversation note={note} />
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </div>
      <button
        type="button"
        className={ui.btnSmall}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await removeNote(note.id);
            if (r.error) setError(r.error);
          })
        }
        aria-label={`Remove note: ${label}`}
      >
        {pending ? "Removing…" : "Remove"}
      </button>
    </li>
  );
}

function PastItem({ note }: { note: NoteRow }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = note.body || "drawing";
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn();
      if (r.error) setError(r.error);
    });
  return (
    <li className={ui.listRow}>
      <div style={{ display: "grid", gap: 4, minWidth: 0, flex: 1 }}>
        <NoteBody note={note} />
        <span className={ui.fine}>{[note.author, note.when, note.saved ? "saved" : null].filter(Boolean).join(" · ")}</span>
        <Conversation note={note} past />
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </div>
      <div className={ui.row} style={{ justifyContent: "flex-end" }}>
        <button type="button" className={ui.btnSmall} disabled={pending} aria-pressed={note.saved} onClick={() => run(() => saveNote(note.id, !note.saved))} aria-label={`${note.saved ? "Unsave" : "Save"} note: ${label}`}>
          {note.saved ? "Saved" : "Save"}
        </button>
        <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => run(() => showAgain(note.id))} aria-label={`Show again: ${label}`}>
          Show again
        </button>
        <button
          type="button"
          className={ui.btnSmall}
          disabled={pending}
          onClick={() => {
            if (confirm("Delete this note for good?")) run(() => deleteNote(note.id));
          }}
          aria-label={`Delete note: ${label}`}
        >
          Delete
        </button>
      </div>
    </li>
  );
}

function FamilyLink({ hasLink: initial }: { hasLink: boolean }) {
  const [hasLink, setHasLink] = useState(initial);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function make() {
    if (hasLink && !link && !confirm("Make a new family link? The old link stops working.")) return;
    start(async () => {
      const r = await makeFamilyLink();
      if (r.error || !r.data) return setError(r.error ?? "Couldn't make a link.");
      setLink(`${window.location.origin}/n/${r.data.token}`);
      setHasLink(true);
      setCopied(false);
    });
  }

  function turnOff() {
    if (!confirm("Turn off the family link? It stops working right away.")) return;
    start(async () => {
      const r = await turnOffFamilyLink();
      if (r.error) return setError(r.error);
      setLink(null);
      setHasLink(false);
    });
  }

  return (
    <section className={ui.card} aria-labelledby="family-h">
      <h2 className={ui.cardTitle} id="family-h">
        Family link
      </h2>
      <p className={ui.help}>
        Anyone with this link can post a note to your frame, no sign-in needed. Share it only with family. For safety it&apos;s shown once; if it&apos;s lost or shared too widely, make a new
        one and the old link stops working.
      </p>
      {link ? (
        <div className={ui.row}>
          <input className={ui.input} readOnly value={link} aria-label="Family link" onFocus={(e) => e.currentTarget.select()} style={{ flex: "1 1 260px" }} />
          <button
            type="button"
            className={ui.btn}
            onClick={async () => {
              await navigator.clipboard.writeText(link).catch(() => {});
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      ) : null}
      <div className={ui.row}>
        <button type="button" className={link ? ui.btnGhost : ui.btn} onClick={make} disabled={pending}>
          {pending ? "Making…" : hasLink || link ? "Make a new link" : "Make a family link"}
        </button>
        {hasLink ? (
          <button type="button" className={ui.btnGhost} onClick={turnOff} disabled={pending}>
            Turn off link
          </button>
        ) : null}
        {hasLink && !link ? <span className={ui.fine}>A link is active.</span> : null}
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </div>
    </section>
  );
}
