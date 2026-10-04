"use client";

import { useState, useTransition } from "react";
import { AUTHOR_MAX, NOTE_LIFETIMES, NOTE_MAX } from "@/lib/notes-text";
import { addNote, makeFamilyLink, removeNote, turnOffFamilyLink } from "./actions";
import ui from "../ui.module.css";

export type NoteRow = { id: string; body: string; author: string | null; viaLink: boolean; when: string; expires: string | null };

export function NotesBoard({ notes, defaultAuthor, hasLink }: { notes: NoteRow[]; defaultAuthor: string; hasLink: boolean }) {
  const [body, setBody] = useState("");
  const [author, setAuthor] = useState(defaultAuthor);
  const [lifetime, setLifetime] = useState<string>("1w");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  function post(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await addNote({ body, author, lifetime });
      if (r.error) return setMsg({ error: r.error });
      setBody("");
      setMsg({ ok: "Posted. Your frame shows it within a minute." });
    });
  }

  return (
    <>
      <section className={ui.card} aria-labelledby="new-note-h">
        <h2 className={ui.cardTitle} id="new-note-h">
          New note
        </h2>
        <form onSubmit={post} style={{ display: "grid", gap: 14 }}>
          <div className={ui.field}>
            <label className={ui.fieldLabel} htmlFor="note-body">
              Note
            </label>
            <textarea id="note-body" className={ui.textarea} value={body} maxLength={NOTE_MAX} onChange={(e) => setBody(e.target.value)} placeholder="Dinner at 7, leftovers in the fridge" aria-describedby="note-count" required />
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
            <button type="submit" className={ui.btn} disabled={pending || !body.trim()}>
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

      <FamilyLink hasLink={hasLink} />
    </>
  );
}

function NoteItem({ note, shown }: { note: NoteRow; shown: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <li className={ui.listRow}>
      <div style={{ display: "grid", gap: 4, minWidth: 0, flex: 1 }}>
        <span style={{ overflowWrap: "anywhere" }}>{note.body}</span>
        <span className={ui.fine}>
          {[note.author, note.when, note.viaLink ? "via family link" : null, note.expires ? `until ${note.expires}` : null, shown ? null : "not shown (older than the newest four)"]
            .filter(Boolean)
            .join(" · ")}
        </span>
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
        aria-label={`Remove note: ${note.body}`}
      >
        {pending ? "Removing…" : "Remove"}
      </button>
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
