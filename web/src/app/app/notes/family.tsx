"use client";

import { useEffect, useState, useTransition } from "react";
import { ChatThread, type ThreadMsg } from "../chat-thread";
import { addFamilyPerson, familyPersonLink, newFamilyPersonLink, replyToNote, turnOffFamilyPerson } from "./actions";
import ui from "../ui.module.css";

export type Person = {
  id: string;
  name: string;
  linkOn: boolean;
  canCopy: boolean; // the link is stored (encrypted) and can be shown again
  last: string | null; // last message or reply, for the list
  lastAt: string | null;
  messages: ThreadMsg[]; // oldest first
};

const linkFor = (token: string) => `${window.location.origin}/n/${token}`;

/** One thread per person: their notes and your replies, with Reply on every message. */
export function Messages({ people }: { people: Person[] }) {
  const talking = people.filter((p) => p.messages.length);
  return (
    <section className={ui.card} aria-labelledby="messages-h">
      <h2 className={ui.cardTitle} id="messages-h">
        Messages
      </h2>
      {talking.length ? (
        <div style={{ display: "grid", gap: 8 }}>
          {talking.map((p, i) => (
            <Thread key={p.id} p={p} startOpen={i === 0} />
          ))}
        </div>
      ) : (
        <p className={ui.help}>When someone sends a note with their family link, your conversation with them shows here, and you can reply to any message.</p>
      )}
    </section>
  );
}

/** One person's thread; open/closed is its own state, so a reply (which re-sorts the list) never collapses it. */
function Thread({ p, startOpen }: { p: Person; startOpen: boolean }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} style={{ borderBottom: "1px solid var(--rule)", paddingBottom: 10 }}>
      <summary style={{ cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 12, padding: "6px 0" }}>
        <strong style={{ fontWeight: 500 }}>{p.name}</strong>
        <span className={ui.fine}>{`${p.messages.length} message${p.messages.length === 1 ? "" : "s"}${p.last ? ` · ${p.last}` : ""}`}</span>
      </summary>
      <ChatThread messages={p.messages} side="owner" personName={p.name} onReply={(id, text) => replyToNote(id, text)} />
    </details>
  );
}

/** People who can post to the frame, each with their own link you can copy or share any time. */
export function Family({ people }: { people: Person[] }) {
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<{ id: string; link: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className={ui.card} aria-labelledby="family-h">
      <h2 className={ui.cardTitle} id="family-h">
        Family
      </h2>
      <p className={ui.help}>
        Add the people who can send notes to your frame. Each person gets their own link (no sign-in) that signs their notes with their name. You can copy or share it again
        any time, so it can&apos;t get lost. If a link is shared too widely, make a new one for that person: only their old link stops working.
      </p>
      {people.length ? (
        <ul className={ui.list} aria-label="Family">
          {people.map((p) => (
            <PersonRow key={p.id} p={p} fresh={fresh?.id === p.id ? fresh.link : null} />
          ))}
        </ul>
      ) : null}
      <form
        className={ui.row}
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addFamilyPerson(name);
            if (r.error || !r.data) return setError(r.error ?? "Couldn't add them.");
            setFresh({ id: r.data.id, link: linkFor(r.data.token) });
            setName("");
            setError(null);
          });
        }}
      >
        <input className={ui.input} style={{ flex: "1 1 200px", maxWidth: 280 }} value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Mom" aria-label="Name of the person to add" />
        <button type="submit" className={ui.btn} disabled={pending || !name.trim()}>
          {pending ? "Adding…" : "Add person"}
        </button>
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </form>
    </section>
  );
}

function PersonRow({ p, fresh }: { p: Person; fresh: string | null }) {
  const [link, setLink] = useState<string | null>(fresh);
  const [note, setNote] = useState<string | null>(fresh ? "Link ready: copy it or share it with them." : null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const reveal = async (): Promise<string | null> => {
    if (link) return link;
    const r = await familyPersonLink(p.id);
    if (r.error || !r.data) {
      setError(r.error ?? "Couldn't get the link.");
      return null;
    }
    const l = linkFor(r.data.token);
    setLink(l);
    return l;
  };
  const copy = () =>
    start(async () => {
      const l = await reveal();
      if (!l) return;
      await navigator.clipboard.writeText(l).catch(() => {});
      setNote("Copied.");
      setError(null);
    });
  const share = () =>
    start(async () => {
      const l = await reveal();
      if (!l) return;
      try {
        await navigator.share({ title: "Send a note to our Paperframe", text: `Hi ${p.name}, use this link to send notes to our frame:`, url: l });
      } catch {
        /* closed the share sheet */
      }
    });
  const renew = () => {
    if (!confirm(`Make a new link for ${p.name}? Their old link stops working.`)) return;
    start(async () => {
      const r = await newFamilyPersonLink(p.id);
      if (r.error || !r.data) return setError(r.error ?? "Couldn't make a link.");
      setLink(linkFor(r.data.token));
      setNote("New link ready. Send it to them.");
      setError(null);
    });
  };
  const off = () => {
    if (!confirm(`Turn off ${p.name}'s link? It stops working right away; your conversation stays.`)) return;
    start(async () => {
      const r = await turnOffFamilyPerson(p.id);
      if (r.error) return setError(r.error);
      setLink(null);
      setNote("Link turned off.");
    });
  };
  const [canShare, setCanShare] = useState(false); // after mount: the server can't know (no hydration mismatch)
  useEffect(() => setCanShare(typeof navigator !== "undefined" && "share" in navigator), []);

  return (
    <li className={ui.listRow} style={{ display: "grid", gap: 8 }}>
      <div className={ui.row} style={{ justifyContent: "space-between" }}>
        <strong style={{ fontWeight: 500 }}>{p.name}</strong>
        <span className={ui.fine}>{p.linkOn ? (p.canCopy || link ? "Link on" : "Link on (made before links could be shown again)") : "Link off"}</span>
      </div>
      {link ? <input className={ui.input} readOnly value={link} aria-label={`${p.name}'s link`} onFocus={(e) => e.currentTarget.select()} /> : null}
      <div className={ui.row}>
        {p.linkOn && (p.canCopy || link) ? (
          <>
            <button type="button" className={ui.btnSmall} onClick={copy} disabled={pending}>
              Copy link
            </button>
            {canShare ? (
              <button type="button" className={ui.btnSmall} onClick={share} disabled={pending}>
                Share
              </button>
            ) : null}
          </>
        ) : null}
        <button type="button" className={ui.btnSmall} onClick={renew} disabled={pending}>
          {p.linkOn ? "New link" : "Turn link on"}
        </button>
        {p.linkOn ? (
          <button type="button" className={ui.link} onClick={off} disabled={pending}>
            Turn off
          </button>
        ) : null}
        {note && !error ? (
          <span className={ui.fine} role="status">
            {note}
          </span>
        ) : null}
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </div>
    </li>
  );
}
