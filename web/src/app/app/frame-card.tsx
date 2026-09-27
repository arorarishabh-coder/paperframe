"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { renameFrame } from "./frame-actions";
import styles from "./home.module.css";

export type Frame = {
  id: string;
  name: string;
  last_sync_at: string | null;
  current_page: string | null;
  agent_version: string | null;
  battery: number | null;
};

const PAGE_NAMES: Record<string, string> = { home: "Home", weather: "Weather", photos: "Photo", portfolio: "Portfolio", news: "Briefing" };

function ago(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function FrameCard({ frame }: { frame: Frame | null }) {
  return frame ? <Connected frame={frame} /> : <ClaimForm />;
}

function ClaimForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await fetch("/api/device/claim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) return setError(body.error ?? "Couldn't connect the frame. Try again.");
    router.refresh();
  }

  return (
    <form className={styles.claim} onSubmit={submit}>
      <p className={styles.deviceState}>No frame connected yet.</p>
      <label htmlFor="claim-code" className={styles.deviceHelp}>
        Turn on your frame. It shows a 6-digit code; enter it here.
      </label>
      <div className={styles.claimRow}>
        <input
          id="claim-code"
          className={styles.codeInput}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9 ]*"
          maxLength={7}
          placeholder="482 913"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-describedby={error ? "claim-error" : undefined}
        />
        <button type="submit" className={styles.primary} disabled={busy || code.replace(/\D/g, "").length !== 6}>
          {busy ? "Connecting…" : "Connect frame"}
        </button>
      </div>
      {error ? (
        <p id="claim-error" className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function Connected({ frame }: { frame: Frame }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(frame.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online = frame.last_sync_at && Date.now() - new Date(frame.last_sync_at).getTime() < 5 * 60 * 1000;
  const [pushState, setPushState] = useState<"idle" | "sending" | "sent">("idle");

  async function pushNow() {
    setPushState("sending");
    setError(null);
    const res = await fetch("/api/device/push", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: frame.id }) });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPushState("idle");
      return setError(body.error ?? "Couldn't reach the frame. Try again.");
    }
    setPushState("sent");
  }

  async function disconnect() {
    if (!confirm(`Disconnect “${frame.name}” from your account? It will show a new code to connect again.`)) return;
    const res = await fetch("/api/device/unclaim", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: frame.id }) });
    if (!res.ok) return setError("Couldn't disconnect the frame. Try again.");
    router.refresh();
  }

  return (
    <div className={styles.connected}>
      {editing ? (
        <form
          className={styles.claimRow}
          onSubmit={(e) => {
            e.preventDefault();
            start(async () => {
              const r = await renameFrame(frame.id, name);
              if (r.error) setError(r.error);
              else setEditing(false);
            });
          }}
        >
          <input className={styles.codeInput} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} aria-label="Frame name" autoFocus />
          <button type="submit" className={styles.primary} disabled={pending}>
            Save name
          </button>
          <button type="button" className={styles.link} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <p className={styles.deviceState}>
          {frame.name}{" "}
          <button type="button" className={styles.link} onClick={() => setEditing(true)}>
            Rename
          </button>
        </p>
      )}
      <p className={styles.deviceHelp}>
        {online ? "Online" : "Offline"} · last check-in {ago(frame.last_sync_at)}
        {frame.current_page ? ` · showing ${PAGE_NAMES[frame.current_page] ?? frame.current_page}` : ""}
        {typeof frame.battery === "number" ? ` · battery ${Math.round(frame.battery)}%` : ""}
      </p>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={pushNow} disabled={pushState === "sending"}>
          {pushState === "sending" ? "Sending…" : "Push now"}
        </button>
        {pushState === "sent" ? (
          <span className={styles.deviceHelp} role="status">
            Sent. Your frame redraws within a minute.
          </span>
        ) : null}
      </div>
      <div className={styles.actions}>
        <a className={styles.link} href={`/api/device/log?id=${frame.id}`}>
          Download log
        </a>
        <button type="button" className={styles.link} onClick={disconnect}>
          Disconnect frame
        </button>
      </div>
    </div>
  );
}
