"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_MAX } from "@/lib/notes-text";
import { postViaLink, sentNoteStatus, type SentNote } from "./actions";
import {
  DoodlePad,
  ModeSwitch,
  type DoodlePadHandle,
} from "../../app/doodle-pad";
import ui from "../../app/ui.module.css";

const NAME_KEY = "paperframe-note-name";
const SENT_KEY = "paperframe-sent-notes"; // ids of notes this phone sent, for "seen" + replies

function readSent(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(SENT_KEY) ?? "[]");
    return Array.isArray(v)
      ? v.filter((x) => typeof x === "string").slice(0, 20)
      : [];
  } catch {
    return [];
  }
}

/** The notes this phone sent: seen on the frame, and replies from the household (checked every 30 s). */
function SentNotes({ token, version }: { token: string; version: number }) {
  const [notes, setNotes] = useState<SentNote[]>([]);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const ids = readSent();
      if (!ids.length) return;
      const r = await sentNoteStatus({ token, ids });
      if (!stop && r.notes) setNotes(r.notes);
    };
    load();
    const t = setInterval(
      () => document.visibilityState === "visible" && load(),
      30000,
    );
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [token, version]);
  if (!notes.length) return null;
  return (
    <section className={ui.card} aria-labelledby="sent-h">
      <h2 className={ui.cardTitle} id="sent-h">
        Your recent notes
      </h2>
      <ul className={ui.list} aria-live="polite">
        {notes.map((n) => (
          <li
            key={n.id}
            className={ui.listRow}
            style={{ display: "grid", gap: 4 }}
          >
            <span style={{ overflowWrap: "anywhere" }}>
              {n.text || (n.drawing ? "A drawing" : "")}
            </span>
            <span
              className={ui.fine}
            >{`Sent ${n.when} · ${n.seen ? `on the frame since ${n.seen}` : "not on the frame yet"}`}</span>
            {n.replies.map((r, i) => (
              <span
                key={i}
                style={{ borderLeft: "2px solid var(--rule)", paddingLeft: 8 }}
              >
                <span
                  className={ui.fine}
                >{`${r.author ?? "Reply"} replied · ${r.when}: `}</span>
                {r.body}
              </span>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FamilyNoteForm({ token }: { token: string }) {
  const [body, setBody] = useState("");
  const [author, setAuthor] = useState("");
  const [lifetime, setLifetime] = useState<string>("1d");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"write" | "draw">("write");
  const [sentVersion, setSentVersion] = useState(0);
  const [blank, setBlank] = useState(true);
  const pad = useRef<DoodlePadHandle>(null);
  const drawing = mode === "draw";

  useEffect(() => {
    try {
      setAuthor(localStorage.getItem(NAME_KEY) ?? "");
    } catch {}
  }, []);

  function send(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await postViaLink({
        token,
        body,
        author,
        lifetime,
        doodle: drawing ? pad.current?.png() : null,
      });
      if (r.error) return setMsg({ error: r.error });
      try {
        localStorage.setItem(NAME_KEY, author);
        if (r.id)
          localStorage.setItem(
            SENT_KEY,
            JSON.stringify(
              [r.id, ...readSent().filter((x) => x !== r.id)].slice(0, 20),
            ),
          );
      } catch {}
      setSentVersion((v) => v + 1);
      setBody("");
      pad.current?.clear();
      setMsg({ ok: "Sent! It shows on the frame within a minute." });
    });
  }

  return (
    <>
      <form onSubmit={send} className={ui.card} style={{ gap: 14 }}>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Your name</span>
          <input
            className={ui.input}
            value={author}
            maxLength={AUTHOR_MAX}
            onChange={(e) => setAuthor(e.target.value)}
            placeholder="Grandma"
            required
            autoComplete="nickname"
          />
        </label>
        <ModeSwitch mode={mode} setMode={setMode} />
        <div hidden={!drawing}>
          <DoodlePad ref={pad} onChange={setBlank} />
        </div>
        <div className={ui.field}>
          <label className={ui.fieldLabel} htmlFor="family-note">
            {drawing ? "Caption (optional)" : "Note"}
          </label>
          <textarea
            id="family-note"
            className={ui.textarea}
            value={body}
            maxLength={NOTE_MAX}
            onChange={(e) => setBody(e.target.value)}
            placeholder="See you Sunday at 6!"
            aria-describedby="family-note-count"
            required={!drawing}
            rows={drawing ? 2 : undefined}
          />
          <span id="family-note-count" className={ui.fine}>
            {body.length}/{NOTE_MAX} · emoji aren&apos;t shown on the frame
          </span>
        </div>
        <label className={ui.field}>
          <span className={ui.fieldLabel}>Keep it up for</span>
          <select
            className={ui.select}
            value={lifetime}
            onChange={(e) => setLifetime(e.target.value)}
          >
            {FAMILY_LIFETIMES.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </label>
        <div className={ui.row}>
          <button
            type="submit"
            className={ui.btn}
            disabled={
              pending ||
              !author.trim() ||
              (drawing ? blank && !body.trim() : !body.trim())
            }
          >
            {pending ? "Sending…" : "Send note"}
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
      <SentNotes token={token} version={sentVersion} />
    </>
  );
}
