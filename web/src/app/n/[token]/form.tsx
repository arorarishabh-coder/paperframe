"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { AUTHOR_MAX, FAMILY_LIFETIMES, NOTE_MAX } from "@/lib/notes-text";
import { postViaLink } from "./actions";
import { DoodlePad, ModeSwitch, type DoodlePadHandle } from "../../app/doodle-pad";
import ui from "../../app/ui.module.css";

const NAME_KEY = "paperframe-note-name";

export function FamilyNoteForm({ token }: { token: string }) {
  const [body, setBody] = useState("");
  const [author, setAuthor] = useState("");
  const [lifetime, setLifetime] = useState<string>("1d");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"write" | "draw">("write");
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
      const r = await postViaLink({ token, body, author, lifetime, doodle: drawing ? pad.current?.png() : null });
      if (r.error) return setMsg({ error: r.error });
      try {
        localStorage.setItem(NAME_KEY, author);
      } catch {}
      setBody("");
      pad.current?.clear();
      setMsg({ ok: "Sent! It shows on the frame within a minute." });
    });
  }

  return (
    <form onSubmit={send} className={ui.card} style={{ gap: 14 }}>
      <label className={ui.field}>
        <span className={ui.fieldLabel}>Your name</span>
        <input className={ui.input} value={author} maxLength={AUTHOR_MAX} onChange={(e) => setAuthor(e.target.value)} placeholder="Grandma" required autoComplete="nickname" />
      </label>
      <ModeSwitch mode={mode} setMode={setMode} />
      <div hidden={!drawing}>
        <DoodlePad ref={pad} onChange={setBlank} />
      </div>
      <div className={ui.field}>
        <label className={ui.fieldLabel} htmlFor="family-note">
          {drawing ? "Caption (optional)" : "Note"}
        </label>
        <textarea id="family-note" className={ui.textarea} value={body} maxLength={NOTE_MAX} onChange={(e) => setBody(e.target.value)} placeholder="See you Sunday at 6!" aria-describedby="family-note-count" required={!drawing} rows={drawing ? 2 : undefined} />
        <span id="family-note-count" className={ui.fine}>
          {body.length}/{NOTE_MAX} · emoji aren&apos;t shown on the frame
        </span>
      </div>
      <label className={ui.field}>
        <span className={ui.fieldLabel}>Keep it up for</span>
        <select className={ui.select} value={lifetime} onChange={(e) => setLifetime(e.target.value)}>
          {FAMILY_LIFETIMES.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      <div className={ui.row}>
        <button type="submit" className={ui.btn} disabled={pending || !author.trim() || (drawing ? blank && !body.trim() : !body.trim())}>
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
  );
}
