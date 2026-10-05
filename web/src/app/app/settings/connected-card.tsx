"use client";

import { useEffect, useState, useTransition } from "react";
import { disconnectAccount, toggleCalendar, turnOffMail } from "./calendar-actions";
import ui from "../ui.module.css";

export type AccountStatus = {
  provider: "google" | "microsoft";
  name: string;
  configured: boolean;
  email: string | null;
  mail: boolean;
  synced: string | null;
  error: string | null;
  calendars: { id: string; name: string; primary: boolean; on: boolean; error: string | null }[];
};

/** Messages for the ?connect=… result of the sign-in round trip. */
const RESULTS: Record<string, { ok?: string; error?: string }> = {
  "google-connected": { ok: "Google Calendar connected. Your main calendar is on the frame within a minute." },
  "microsoft-connected": { ok: "Microsoft 365 connected. Your calendar is on the frame within a minute." },
  "google-cancelled": { error: "Google sign-in was cancelled." },
  "microsoft-cancelled": { error: "Microsoft sign-in was cancelled." },
  "google-denied": { error: "Calendar access wasn't allowed. Connect again and allow calendar access." },
  "microsoft-denied": { error: "Access wasn't allowed. Connect again and allow access." },
  "google-failed": { error: "Couldn't connect Google. Try again." },
  "microsoft-failed": { error: "Couldn't connect Microsoft 365. Try again." },
  "google-not-set-up": { error: "Google sign-in isn't set up on Paperframe yet." },
  "microsoft-not-set-up": { error: "Microsoft sign-in isn't set up on Paperframe yet." },
  expired: { error: "That sign-in took too long or was already used. Try again." },
  busy: { error: "Too many tries just now. Try again in a little while." },
};

export function ConnectedCard({ accounts, mailStatus }: { accounts: AccountStatus[]; mailStatus: string | null }) {
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("connect");
    if (q && RESULTS[q]) {
      setResult(RESULTS[q]);
      window.history.replaceState(null, "", window.location.pathname + window.location.hash); // a reload doesn't repeat it
    }
  }, []);

  return (
    <section className={ui.card} aria-labelledby="connected-h">
      <h2 className={ui.cardTitle} id="connected-h">
        Calendars &amp; email
      </h2>
      <p className={ui.help}>
        Sign in to show your calendars on the frame&apos;s Agenda and My Day pages, refreshed every 15 minutes. Read-only: Paperframe never changes your calendar or sends email.
      </p>
      {result?.ok ? (
        <p className={ui.ok} role="status">
          {result.ok}
        </p>
      ) : null}
      {result?.error ? (
        <p className={ui.error} role="alert">
          {result.error}
        </p>
      ) : null}
      {accounts.map((a) => (
        <Account key={a.provider} a={a} mailStatus={a.provider === "microsoft" ? mailStatus : null} />
      ))}
    </section>
  );
}

function Account({ a, mailStatus }: { a: AccountStatus; mailStatus: string | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      setError(null);
      const r = await fn();
      if (r.error) setError(r.error);
    });
  const label = a.provider === "google" ? "Google Calendar" : "Microsoft 365 (Outlook)";

  return (
    <div style={{ display: "grid", gap: 10, borderTop: "1px solid var(--rule)", paddingTop: 14 }} aria-label={label} role="group">
      <div className={ui.row} style={{ justifyContent: "space-between" }}>
        <strong>{label}</strong>
        {a.email ? (
          <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => confirm(`Disconnect ${a.name}? Its calendars${a.provider === "microsoft" ? " and email tasks" : ""} leave the frame.`) && run(() => disconnectAccount(a.provider))}>
            Disconnect
          </button>
        ) : null}
      </div>

      {!a.configured ? (
        <p className={ui.fine}>Not set up on this Paperframe yet.</p>
      ) : !a.email ? (
        <div className={ui.row}>
          <a className={ui.btn} href={`/api/connect/${a.provider}/start`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
            {`Connect ${label}`}
          </a>
          {a.provider === "google" ? <span className={ui.fine}>If Google says &quot;Google hasn&apos;t verified this app&quot;, tap Advanced, then Go to Paperframe. On the next screen, tick the calendar box.</span> : null}
        </div>
      ) : (
        <>
          <span className={ui.fine}>{[`Connected as ${a.email}`, a.synced ? `synced ${a.synced}` : null].filter(Boolean).join(" · ")}</span>
          {a.error ? (
            <div className={ui.row}>
              <span className={ui.error}>{a.error}</span>
              <a className={ui.btnSmall} href={`/api/connect/${a.provider}/start`} style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
                Connect again
              </a>
            </div>
          ) : null}
          {a.calendars.length ? (
            <fieldset style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 8 }}>
              <legend className={ui.fieldLabel} style={{ marginBottom: 6 }}>
                Show on the frame
              </legend>
              {a.calendars.map((c) => (
                <CalendarToggle key={c.id} provider={a.provider} c={c} />
              ))}
            </fieldset>
          ) : null}
          {a.provider === "microsoft" ? (
            <div style={{ display: "grid", gap: 6 }}>
              <span className={ui.fieldLabel}>Email tasks</span>
              <p className={ui.help} style={{ margin: 0 }}>
                Every 30 minutes, Claude (Anthropic&apos;s AI) reads up to 40 inbox emails from the last two days (not the Other tab): sender, subject, Outlook&apos;s short preview and
                whether each is read, flagged or important. It puts what you need to do on the My Day page. Only the task list is kept, never your emails. Anyone who sees the frame sees
                the tasks. Turning this off or disconnecting stops it at once; to also remove Paperframe&apos;s access at Microsoft, go to myapps.microsoft.com (work) or
                account.live.com/consent/Manage (personal).
              </p>
              {a.mail ? (
                <div className={ui.row}>
                  <span className={ui.fine}>{mailStatus ? `On · ${mailStatus}` : "On · first tasks within a few minutes"}</span>
                  <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => run(() => turnOffMail())}>
                    Turn off
                  </button>
                </div>
              ) : (
                <div className={ui.row}>
                  <a className={ui.btnGhost} href="/api/connect/microsoft/start?mail=1" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>
                    Turn on email tasks
                  </a>
                  <span className={ui.fine}>Microsoft asks you to allow reading mail.</span>
                </div>
              )}
            </div>
          ) : null}
        </>
      )}
      {error ? (
        <span className={ui.error} role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/** Flips at once; goes back (with the reason) if the server says no. */
function CalendarToggle({ provider, c }: { provider: AccountStatus["provider"]; c: AccountStatus["calendars"][number] }) {
  const [on, setOn] = useState(c.on);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  useEffect(() => setOn(c.on), [c.on]);
  return (
    <label className={ui.check}>
      <input
        type="checkbox"
        checked={on}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.checked;
          setOn(next);
          setError(null);
          start(async () => {
            const r = await toggleCalendar(provider, c.id, next);
            if (r.error) {
              setOn(!next);
              setError(r.error);
            }
          });
        }}
      />
      <span>
        {c.name}
        {c.primary ? <span className={ui.fine}> (main)</span> : null}
        {error || c.error ? <span className={ui.error}>{` ${error ?? c.error}`}</span> : null}
      </span>
    </label>
  );
}
