"use client";

import { useEffect, useState, useTransition } from "react";
import { disconnectSchwabAction, refreshSchwabNow } from "./actions";
import ui from "../ui.module.css";

export type SchwabView = {
  configured: boolean;
  state: "off" | "ok" | "soon" | "expired";
  expiresAt: string | null;
  lastOkAt: string | null;
  error: string | null;
  holdings: number;
  manual: number;
  timeZone: string; // the user's setting: server and browser format times the same way
  flash: string | null; // ?schwab=… after the sign-in round trip
};

const FLASH: Record<string, string> = {
  connected: "Schwab connected. Your holdings are on the frame.",
  "connected-later": "Schwab connected. Schwab was slow to send your holdings; they'll appear within the hour (or tap Refresh from Schwab).",
  cancelled: "Schwab sign-in was cancelled.",
  denied: "Schwab didn't allow access. Try connecting again.",
  expired: "That sign-in link expired. Try again.",
  failed: "Couldn't connect to Schwab. Try again in a minute.",
  busy: "Too many tries. Wait a few minutes and try again.",
  "not-set-up": "Schwab isn't set up on this site yet.",
};

const when = (iso: string, timeZone: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone });

function daysLeft(iso: string | null) {
  if (!iso) return null;
  const h = (new Date(iso).getTime() - Date.now()) / 3600e3;
  if (h <= 0) return null;
  const d = Math.ceil(h / 24);
  return h < 24 ? `${Math.max(1, Math.round(h))} hour${Math.round(h) === 1 ? "" : "s"}` : `${d} day${d === 1 ? "" : "s"}`;
}

export function SchwabCard({ v }: { v: SchwabView }) {
  const [msg, setMsg] = useState<string | null>(v.flash ? (FLASH[v.flash] ?? null) : null);
  const [pending, start] = useTransition();
  useEffect(() => {
    if (v.flash) window.history.replaceState(null, "", window.location.pathname + window.location.hash); // a reload doesn't repeat it
  }, [v.flash]);
  if (!v.configured && v.state === "off") return null; // still shown when connected, so it can be disconnected
  const connect = (
    <a className={v.state === "off" ? ui.btn : ui.btnSmall} style={{ textDecoration: "none" }} href="/api/connect/schwab/start">
      {v.state === "off" ? "Connect Schwab" : "Reconnect Schwab"}
    </a>
  );
  const left = daysLeft(v.expiresAt);

  return (
    <section className={ui.card} aria-labelledby="schwab-h">
      <div className={ui.cardHead}>
        <h2 id="schwab-h" className={ui.cardTitle}>
          Charles Schwab
        </h2>
        {v.state !== "off" ? <span className={ui.fine}>{v.state === "expired" ? "Sign-in expired" : "Connected · read-only"}</span> : null}
      </div>

      {v.state === "off" ? (
        <p className={ui.help}>
          Show your Schwab holdings on the frame instead of typing them in. Read-only: Paperframe can see positions, never trade. Schwab asks you to sign in again every 7 days.
        </p>
      ) : (
        <div className={ui.help}>
          <p>
            {v.holdings} holding{v.holdings === 1 ? "" : "s"} from Schwab
            {v.lastOkAt ? ` · updated ${when(v.lastOkAt, v.timeZone)}` : ""}.
            {v.manual ? ` Your ${v.manual} manually entered holding${v.manual === 1 ? " is" : "s are"} kept, but not shown on the frame while Schwab is connected.` : ""}
          </p>
          {v.state === "expired" ? (
            <p className={ui.error} role="alert">
              Your Schwab sign-in expired. The frame keeps showing the last holdings until you reconnect.
            </p>
          ) : v.state === "soon" ? (
            <p role="status" suppressHydrationWarning>
              <strong>Reconnect within {left}</strong> to keep your holdings updating (Schwab needs a new sign-in every 7 days).
            </p>
          ) : left ? (
            <p className={ui.fine} suppressHydrationWarning>You&apos;ll need to reconnect in {left} (Schwab&apos;s rule). You&apos;ll be reminded here and on the frame.</p>
          ) : null}
          {v.error && v.state !== "expired" ? <p className={ui.fine}>{v.error}</p> : null}
        </div>
      )}

      <div className={ui.row}>
        {connect}
        {v.state === "ok" || v.state === "soon" ? (
          <button
            type="button"
            className={ui.btnSmall}
            disabled={pending}
            onClick={() =>
              start(async () => {
                const r = await refreshSchwabNow();
                setMsg(r.error ?? `Updated: ${r.data?.holdings ?? 0} holding${r.data?.holdings === 1 ? "" : "s"}${r.data?.skipped ? ` (${r.data.skipped} position${r.data.skipped === 1 ? "" : "s"} not shown: options, bonds, cash or short)` : ""}.`);
              })
            }
          >
            {pending ? "Refreshing…" : "Refresh from Schwab"}
          </button>
        ) : null}
        {v.state !== "off" ? (
          <button
            type="button"
            className={ui.link}
            disabled={pending}
            onClick={() => {
              if (confirm("Disconnect Schwab? Its holdings are removed from Paperframe and your manual holdings come back on the frame."))
                start(async () => {
                  const r = await disconnectSchwabAction();
                  setMsg(r.error ?? "Schwab disconnected.");
                });
            }}
          >
            Disconnect
          </button>
        ) : null}
      </div>
      {msg ? (
        <p className={ui.fine} role="status">
          {msg}
        </p>
      ) : null}
    </section>
  );
}
