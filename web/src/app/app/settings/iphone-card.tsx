"use client";

import { useState, useTransition } from "react";
import { disconnectIphone, makeAppleKey } from "./iphone-actions";
import ui from "../ui.module.css";

export type IphoneStatus = { connected: boolean; lastSync: string | null; sleep: string | null; list: string | null };

function Copy({ value, label }: { value: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className={ui.row}>
      <input className={ui.input} readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} style={{ flex: "1 1 240px" }} />
      <button
        type="button"
        className={ui.btnSmall}
        onClick={async () => {
          await navigator.clipboard.writeText(value).catch(() => {});
          setDone(true);
        }}
      >
        {done ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export function IphoneCard({ status }: { status: IphoneStatus }) {
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(status.connected);
  const [pending, start] = useTransition();
  const url = typeof window === "undefined" ? "" : `${window.location.origin}/api/apple/ingest`;

  function make() {
    if (connected && !confirm("Make a new key? The shortcut stops syncing until you paste the new key into it.")) return;
    start(async () => {
      const r = await makeAppleKey();
      if (r.error || !r.data) return setError(r.error ?? "Couldn't make a key.");
      setKey(r.data.key);
      setConnected(true);
    });
  }
  function disconnect() {
    if (!confirm("Disconnect your iPhone? The key stops working and synced sleep and reminders are deleted.")) return;
    start(async () => {
      const r = await disconnectIphone();
      if (r.error) return setError(r.error);
      setKey(null);
      setConnected(false);
    });
  }

  return (
    <section className={ui.card} aria-labelledby="iphone-h">
      <h2 className={ui.cardTitle} id="iphone-h">
        iPhone: sleep and reminders
      </h2>
      <p className={ui.help}>
        A Shortcut on your iPhone sends last night&apos;s sleep and one Reminders list to your frame. Apple has no cloud access to this data, so the phone pushes it, only to your
        Paperframe. Only nightly totals and open reminders are kept; disconnecting deletes them.
      </p>
      {connected ? (
        <p className={ui.fine}>
          {status.lastSync ? `Last sync ${status.lastSync}.` : "Connected, waiting for the first sync."}
          {status.sleep ? ` Last night: ${status.sleep}.` : ""}
          {status.list ? ` ${status.list}.` : ""}
        </p>
      ) : null}

      {key ? (
        <div style={{ display: "grid", gap: 10 }}>
          <p className={ui.help}>
            <strong>Your key</strong> (shown once; it goes in step 9):
          </p>
          <Copy value={key} label="Shortcut key" />
          <p className={ui.help}>
            <strong>Address</strong> (step 9):
          </p>
          <Copy value={url} label="Sync address" />
          <ol className={ui.help} style={{ paddingLeft: 20, display: "grid", gap: 6 }}>
            <li>Open the Shortcuts app and tap + to make a new shortcut. Name it “Paperframe Sync”.</li>
            <li>Add Find Health Samples. Type: Sleep Analysis (called “Sleep” on some iOS versions). Filter: Start Date is in the last 36 hours.</li>
            <li>Add Repeat with Each (Health Samples). Inside it add Text and fill it with: Repeat Item’s Start Date, then |, then Repeat Item’s End Date, then |, then Repeat Item’s Value. Tap each date, set Date Format to ISO 8601 and turn on Include ISO 8601 Time.</li>
            <li>After the repeat, add Combine Text: Repeat Results, with New Lines. Rename the result “Sleep”.</li>
            <li>Add Find Reminders. Filter: List is your list (e.g. Groceries) and Is Not Completed.</li>
            <li>Add Repeat with Each (Reminders). Inside it add Text: Repeat Item’s Title, then |, then Repeat Item’s Due Date (ISO 8601, with Include ISO 8601 Time on).</li>
            <li>After the repeat, add Combine Text: Repeat Results, with New Lines. Rename it “Reminders”.</li>
            <li>Add Get Contents of URL. Paste the address above.</li>
            <li>
              Tap Show More. Method: POST. Headers: add Authorization with the value Bearer, a space, then your key. Request Body: JSON with three Text fields: sleep_raw = Sleep,
              reminders_list = your list’s name, reminders_raw = Reminders.
            </li>
            <li>Add Show Result, then tap ▶. You should see something like “Slept 6 h 48 m … 5 open in Groceries”.</li>
            <li>
              Automation tab → + → Alarm → “When my wake-up alarm is stopped” → Run Immediately → Paperframe Sync. Add a second one for “When iPhone is disconnected from power” for
              reminder updates during the day.
            </li>
          </ol>
        </div>
      ) : null}

      <div className={ui.row}>
        <button type="button" className={key || connected ? ui.btnGhost : ui.btn} onClick={make} disabled={pending}>
          {pending ? "Working…" : connected ? "Make a new key" : "Connect iPhone"}
        </button>
        {connected ? (
          <button type="button" className={ui.btnGhost} onClick={disconnect} disabled={pending}>
            Disconnect
          </button>
        ) : null}
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </div>
    </section>
  );
}
