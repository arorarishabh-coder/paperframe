"use client";

import { useState, useTransition } from "react";
import { deleteAccount, invite, uninvite } from "./actions";
import ui from "../ui.module.css";

export function PeopleCard({ ownerEmail, invites }: { ownerEmail: string; invites: { email: string; note: string | null }[] }) {
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className={ui.card} aria-labelledby="people-h">
      <h2 id="people-h" className={ui.cardTitle}>
        People
      </h2>
      <p className={ui.help}>Paperframe is private. Only these Google accounts can sign in, and each gets their own frame, photos and settings.</p>
      <div className={ui.list}>
        <div className={ui.listRow}>
          <span className={ui.grow}>{ownerEmail}</span>
          <span className={ui.fine}>Owner</span>
        </div>
        {invites.map((i) => (
          <div key={i.email} className={ui.listRow}>
            <span className={ui.grow}>
              {i.email}
              {i.note ? <span className={ui.fine}> · {i.note}</span> : null}
            </span>
            <button
              type="button"
              className={ui.btnSmall}
              disabled={pending}
              onClick={() => {
                if (!confirm(`Remove ${i.email}? They won't be able to sign in any more.`)) return;
                start(async () => {
                  const r = await uninvite(i.email);
                  setError(r.error ?? null);
                });
              }}
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <form
        className={ui.row}
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await invite(email, note);
            if (r.error) setError(r.error);
            else {
              setError(null);
              setEmail("");
              setNote("");
            }
          });
        }}
      >
        <input className={ui.input} style={{ flex: "2 1 220px" }} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="their.name@gmail.com" aria-label="Email to invite" required />
        <input className={ui.input} style={{ flex: "1 1 140px" }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional)" aria-label="Note" maxLength={60} />
        <button type="submit" className={ui.btn} disabled={pending || !email.includes("@")}>
          Invite
        </button>
      </form>
      {error ? (
        <p className={ui.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}

export function AccountCard({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <section className={ui.card} aria-labelledby="acct-h">
      <h2 id="acct-h" className={ui.cardTitle}>
        Account
      </h2>
      <p className={ui.help}>Signed in as {email}.</p>
      <div className={ui.row}>
        <form action="/auth/signout" method="post">
          <button type="submit" className={ui.btnGhost}>
            Sign out
          </button>
        </form>
        {!open ? (
          <button type="button" className={ui.link} onClick={() => setOpen(true)}>
            Delete account…
          </button>
        ) : null}
      </div>
      {open ? (
        <div className={ui.field}>
          <p className={ui.help}>
            This permanently deletes your photos, holdings, settings and caption history, and disconnects your frame (it will show a new code). It can&apos;t be undone.
          </p>
          <div className={ui.row}>
            <input className={ui.input} style={{ maxWidth: 220 }} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder='Type "delete"' aria-label='Type "delete" to confirm' />
            <button
              type="button"
              className={ui.btn}
              disabled={pending || confirmText.trim().toLowerCase() !== "delete"}
              onClick={() =>
                start(async () => {
                  const r = await deleteAccount(confirmText);
                  if (r?.error) setError(r.error);
                })
              }
            >
              {pending ? "Deleting…" : "Delete my account"}
            </button>
            <button type="button" className={ui.link} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
          {error ? (
            <p className={ui.error} role="alert">
              {error}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
