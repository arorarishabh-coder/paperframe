"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { FAMILY_LIFETIMES, NOTE_MAX } from "@/lib/notes-text";
import { conversation, postViaLink, type ThreadNote } from "./actions";
import { ChatThread } from "../../app/chat-thread";
import {
  DoodlePad,
  ModeSwitch,
  type DoodlePadHandle,
} from "../../app/doodle-pad";
import ui from "../../app/ui.module.css";

/** This person's whole conversation with the frame, from the server (checked every 30 s while visible). */
function Conversation({ token, version }: { token: string; version: number }) {
  const [notes, setNotes] = useState<ThreadNote[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let stop = false;
    const load = async () => {
      const r = await conversation({ token });
      if (stop) return;
      if (r.notes) setNotes(r.notes);
      setError(r.error ?? null); // e.g. the link was turned off while the page was open
    };
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 30000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [token, version]);
  if (error)
    return (
      <p className={ui.error} role="alert">
        {error}
      </p>
    );
  if (!notes?.length) return null;
  return (
    <section className={ui.card} aria-labelledby="sent-h">
      <h2 className={ui.cardTitle} id="sent-h">
        Your messages
      </h2>
      <p className={ui.fine}>Replies from the family show up here. Keep this page (add it to your home screen) to come back to the conversation.</p>
      <ChatThread messages={[...notes].reverse()} side="family" personName="you" />
    </section>
  );
}

export function FamilyNoteForm({ token, name }: { token: string; name: string }) {
  const [body, setBody] = useState("");
  const [lifetime, setLifetime] = useState<string>("1d");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"write" | "draw">("write");
  const [sentVersion, setSentVersion] = useState(0);
  const [blank, setBlank] = useState(true);
  const pad = useRef<DoodlePadHandle>(null);
  const drawing = mode === "draw";

  function send(e: React.FormEvent) {
    e.preventDefault();
    start(async () => {
      const r = await postViaLink({
        token,
        body,
        lifetime,
        doodle: drawing ? pad.current?.png() : null,
      });
      if (r.error) return setMsg({ error: r.error });
      setSentVersion((v) => v + 1);
      setBody("");
      pad.current?.clear();
      setMsg({ ok: "Sent! It shows on the frame within a minute." });
    });
  }

  return (
    <>
      <form onSubmit={send} className={ui.card} style={{ gap: 14 }}>
        <p className={ui.fine}>{`Sending as ${name}`}</p>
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
      <Conversation token={token} version={sentVersion} />
    </>
  );
}
