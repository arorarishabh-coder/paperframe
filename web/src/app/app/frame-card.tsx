"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  addFrameWifi,
  removeFrameWifi,
  renameFrame,
  sendFrameCommand,
} from "./frame-actions";
import styles from "./home.module.css";

export type Frame = {
  id: string;
  name: string;
  last_sync_at: string | null;
  current_page: string | null;
  agent_version: string | null;
  battery: number | null;
  net?: {
    state: string | null;
    ssid: string | null;
    signal: number | null;
    known: string[];
    power: string | null;
  } | null;
  time_ok?: boolean | null;
  health?: {
    uptime_s: number | null;
    netd: string | null;
    update: string | null;
    at: string | null;
  } | null;
};

export type FrameCommand = {
  id: string;
  kind: string;
  status: string;
  result: string | null;
  created_at: string;
};

export type WifiRequest = {
  id: string;
  ssid: string;
  status: "pending" | "saved" | "failed";
  error: string | null;
};

/** "Sun 11:10 AM" in the frame owner's time zone (the same on the server render and in the browser). */
function when(iso: string | null, timeZone: string): string {
  if (!iso) return "never";
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

const PAGE_NAMES: Record<string, string> = {
  morning: "Morning",
  agenda: "Agenda",
  day: "My Day",
  world: "World Clock",
  home: "Home",
  weather: "Weather",
  photos: "Photo",
  portfolio: "Portfolio",
  news: "Briefing",
  notes: "Notes",
  commute: "Commute",
  reminders: "Reminders",
};

function ago(iso: string | null): string {
  if (!iso) return "never";
  const s = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 1000),
  );
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} days ago`;
}

export function FrameCard({
  frame,
  pages = [],
  wifi = [],
  commands = [],
  latest = "",
  timeZone = "UTC",
}: {
  frame: Frame | null;
  pages?: string[];
  wifi?: WifiRequest[];
  commands?: FrameCommand[];
  latest?: string;
  timeZone?: string;
}) {
  return frame ? (
    <Connected
      frame={frame}
      pages={pages}
      wifi={wifi}
      commands={commands}
      latest={latest}
      timeZone={timeZone}
    />
  ) : (
    <ClaimForm />
  );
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
    const res = await fetch("/api/device/claim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
    });
    const body = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok)
      return setError(body.error ?? "Couldn't connect the frame. Try again.");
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
        <button
          type="submit"
          className={styles.primary}
          disabled={busy || code.replace(/\D/g, "").length !== 6}
        >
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

function Connected({
  frame,
  pages,
  wifi,
  commands,
  latest,
  timeZone,
}: {
  frame: Frame;
  pages: string[];
  wifi: WifiRequest[];
  commands: FrameCommand[];
  latest: string;
  timeZone: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(frame.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const online =
    frame.last_sync_at &&
    Date.now() - new Date(frame.last_sync_at).getTime() < 25 * 3600 * 1000; // checks in once a day
  const [pushState, setPushState] = useState<"idle" | "sending" | "sent">(
    "idle",
  );
  // Sync now (0.2.5): the frame is woken over its Realtime line; older frames wait for the morning.
  const [woken, setWoken] = useState(false);
  const canWake =
    !!frame.agent_version &&
    frame.agent_version.localeCompare("0.2.5", "en", { numeric: true }) >= 0;
  // Which push is in flight / last sent: null = plain "Sync now", else a page ("Show on frame").
  const [pushPage, setPushPage] = useState<string | null>(null);

  async function pushNow(page: string | null = null) {
    setPushState("sending");
    setPushPage(page);
    setError(null);
    const res = await fetch("/api/device/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: frame.id, page }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      setPushState("idle");
      return setError(body.error ?? "Couldn't reach the frame. Try again.");
    }
    setWoken(!!body.woken && canWake);
    setPushState("sent");
  }

  async function disconnect() {
    if (
      !confirm(
        `Disconnect “${frame.name}” from your account? It will show a new code to connect again.`,
      )
    )
      return;
    const res = await fetch("/api/device/unclaim", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: frame.id }),
    });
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
          <input
            className={styles.codeInput}
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={40}
            aria-label="Frame name"
            autoFocus
          />
          <button type="submit" className={styles.primary} disabled={pending}>
            Save name
          </button>
          <button
            type="button"
            className={styles.link}
            onClick={() => setEditing(false)}
          >
            Cancel
          </button>
        </form>
      ) : (
        <p className={styles.deviceState}>
          {frame.name}{" "}
          <button
            type="button"
            className={styles.link}
            onClick={() => setEditing(true)}
          >
            Rename
          </button>
        </p>
      )}
      {!online ? (
        <p className={styles.error} role="alert">
          {`Your frame hasn't checked in since ${when(frame.last_sync_at, timeZone)}. `}
          Make sure it&apos;s plugged into a wall charger (a laptop USB port
          isn&apos;t enough). If it moved or your Wi-Fi changed, the frame shows
          steps on its screen to join a new network. It fixes its clock and
          catches up as soon as it&apos;s back online.
        </p>
      ) : null}
      <p className={styles.deviceHelp}>
        {online ? "Online" : "Offline"} · last check-in{" "}
        {ago(frame.last_sync_at)}
        {frame.net?.ssid
          ? ` · Wi-Fi ${frame.net.ssid}${typeof frame.net.signal === "number" ? ` (${frame.net.signal}%)` : ""}`
          : ""}
        {frame.current_page
          ? ` · showing ${PAGE_NAMES[frame.current_page] ?? frame.current_page}`
          : ""}
        {typeof frame.battery === "number"
          ? ` · battery ${Math.round(frame.battery)}%`
          : ""}
      </p>
      {frame.net?.power ? (
        <p
          className={styles.error}
        >{`${frame.net.power}: use the 5 V 2.5 A wall charger, or the frame can drop off Wi-Fi.`}</p>
      ) : null}
      <FrameWifi
        frameId={frame.id}
        known={frame.net?.known ?? []}
        requests={wifi}
      />
      <ManageFrame
        frame={frame}
        commands={commands}
        latest={latest}
        online={!!online}
        timeZone={timeZone}
      />
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {pages.length > 1 ? (
        <div className={styles.showOn} role="group" aria-labelledby="show-on-h">
          <span className="label" id="show-on-h">
            Show on frame
          </span>
          <div className={styles.pageChips}>
            {pages.map((p) => (
              <button
                key={p}
                type="button"
                className={styles.chip}
                aria-pressed={frame.current_page === p}
                onClick={() => pushNow(p)}
                disabled={pushState === "sending"}
              >
                {pushState === "sending" && pushPage === p
                  ? "Sending…"
                  : (PAGE_NAMES[p] ?? p)}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className={styles.actions}>
        <button
          type="button"
          className={styles.primary}
          onClick={() => pushNow()}
          disabled={pushState === "sending"}
        >
          {pushState === "sending" && pushPage === null
            ? "Sending…"
            : "Sync now"}
        </button>
        {pushState === "sent" ? (
          <span className={styles.deviceHelp} role="status">
            {woken
              ? pushPage
                ? `Sent. ${PAGE_NAMES[pushPage] ?? pushPage} should appear in a few seconds and stays for 5 minutes.`
                : "Sent. Your frame should update in a few seconds."
              : pushPage
                ? `Saved. ${PAGE_NAMES[pushPage] ?? pushPage} appears at the frame's morning check-in.`
                : "Saved. Your frame updates at its morning check-in."}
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

/** Wi-Fi networks the frame knows, and adding one before a move (it joins it on its own there). */
function FrameWifi({
  frameId,
  known,
  requests,
}: {
  frameId: string;
  known: string[];
  requests: WifiRequest[];
}) {
  const [ssid, setSsid] = useState("");
  const [psk, setPsk] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const label = {
    pending: "waiting for the frame",
    saved: "saved on the frame",
    failed: "couldn't be saved",
  } as const;

  return (
    <details className={styles.wifi}>
      <summary>Frame Wi-Fi</summary>
      <p className={styles.deviceHelp}>
        {known.length
          ? `Networks the frame knows: ${known.join(", ")}.`
          : "The frame hasn't reported its networks yet."}{" "}
        Moving the frame? Add the new network here first, and it connects by
        itself when it gets there. Or, at the new place, the frame shows a setup
        network on its screen to join from your phone.
      </p>
      {requests.length ? (
        <ul
          className={styles.wifiList}
          aria-label="Networks added for the frame"
        >
          {requests.map((r) => (
            <li key={r.id}>
              <span>{`${r.ssid}: ${label[r.status]}${r.error ? ` (${r.error})` : ""}`}</span>
              {r.status !== "saved" ? (
                <button
                  type="button"
                  className={styles.link}
                  disabled={pending}
                  onClick={() =>
                    start(async () => void (await removeFrameWifi(r.id)))
                  }
                >
                  Remove
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className={styles.wifiForm}
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await addFrameWifi(frameId, ssid, psk);
            if (r.error) return setMsg({ error: r.error });
            setSsid("");
            setPsk("");
            setMsg({
              ok: "Added. The frame saves it within a minute (while it's online).",
            });
          });
        }}
      >
        <input
          className={styles.codeInput}
          value={ssid}
          onChange={(e) => setSsid(e.target.value)}
          maxLength={32}
          placeholder="Network name"
          aria-label="Network name"
          autoComplete="off"
          spellCheck={false}
        />
        <input
          className={styles.codeInput}
          value={psk}
          onChange={(e) => setPsk(e.target.value)}
          maxLength={64}
          placeholder="Password"
          aria-label="Network password"
          type="password"
          autoComplete="new-password"
        />
        <button
          type="submit"
          className={styles.primary}
          disabled={pending || !ssid.trim()}
        >
          {pending ? "Adding…" : "Add network"}
        </button>
      </form>
      {msg?.ok ? (
        <p className={styles.deviceHelp} role="status">
          {msg.ok}
        </p>
      ) : null}
      {msg?.error ? (
        <p className={styles.error} role="alert">
          {msg.error}
        </p>
      ) : null}
    </details>
  );
}

const ACTIONS: {
  kind: string;
  label: string;
  help: string;
  confirm?: string;
}[] = [
  {
    kind: "refresh",
    label: "Refresh screen",
    help: "Fetch the latest pages and redraw the glass cleanly.",
  },
  {
    kind: "restart",
    label: "Restart frame software",
    help: "Restarts Paperframe on the frame (about 20 seconds).",
  },
  {
    kind: "reboot",
    label: "Reboot frame",
    help: "Restarts the whole frame (about 2 minutes).",
    confirm: "Reboot the frame? It's back in about 2 minutes.",
  },
  {
    kind: "wifi_setup",
    label: "Start Wi-Fi setup",
    help: "For a move: the frame leaves your Wi-Fi and shows a setup network on its screen to join from a phone.",
    confirm:
      "Start Wi-Fi setup? The frame leaves your Wi-Fi now and shows setup steps on its screen. It goes back to known networks after a few minutes if nobody sets it up.",
  },
  {
    kind: "send_logs",
    label: "Send logs",
    help: "Uploads the frame's recent log (no passwords) for Download log.",
  },
];
const KIND_NAMES: Record<string, string> = {
  refresh: "Refresh",
  restart: "Restart",
  reboot: "Reboot",
  wifi_setup: "Wi-Fi setup",
  send_logs: "Send logs",
  update: "Software update",
};
const STATUS_NAMES: Record<string, string> = {
  pending: "waiting for the frame",
  sent: "sent to the frame",
  done: "done",
  failed: "failed",
  expired: "expired (frame was offline)",
};

function uptime(s: number | null | undefined) {
  if (s == null) return null;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min`;
  if (s < 86400) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

/** Remote management: health at a glance, and commands that reach the frame at its next check-in. */
function ManageFrame({
  frame,
  commands,
  latest,
  online,
  timeZone,
}: {
  frame: Frame;
  commands: FrameCommand[];
  latest: string;
  online: boolean;
  timeZone: string;
}) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const version = frame.agent_version;
  const updateAvailable =
    !!latest &&
    !!version &&
    latest.localeCompare(version, "en", { numeric: true }) > 0;
  // Remote management arrived in 0.2.0: older frames can't act on commands (or update themselves).
  const capable =
    !!version && version.localeCompare("0.2.0", "en", { numeric: true }) >= 0;
  const send = (kind: string, confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    start(async () => {
      const r = await sendFrameCommand(frame.id, kind);
      setMsg(
        r.error
          ? { error: r.error }
          : {
              ok: online
                ? `Sent. The frame acts on it within a minute.`
                : "Queued. The frame acts on it as soon as it's back online.",
            },
      );
    });
  };
  const facts = [
    version ? `software ${version}` : null,
    frame.time_ok === false
      ? "clock not confirmed yet"
      : frame.time_ok
        ? "clock synced"
        : null,
    uptime(frame.health?.uptime_s)
      ? `running ${uptime(frame.health?.uptime_s)}`
      : null,
    frame.health?.at ? `reported ${ago(frame.health.at)}` : null,
    frame.health?.netd ? `Wi-Fi keeper ${frame.health.netd}` : null,
  ].filter(Boolean);

  return (
    <details className={styles.wifi}>
      <summary>Manage frame</summary>
      <p className={styles.deviceHelp}>
        {facts.length
          ? `${facts.join(" · ")}.`
          : "The frame hasn't reported its health yet."}
      </p>
      {frame.health?.update ? (
        <p
          className={styles.deviceHelp}
        >{`Last update: ${frame.health.update}`}</p>
      ) : null}
      {!capable ? (
        <p className={styles.deviceHelp}>
          {`This frame's software (${version ?? "unknown"}) is older than remote management. It needs a one-time update by the person who set it up; after that, commands and updates work from here.`}
        </p>
      ) : (
        <div className={styles.manageGrid}>
          {updateAvailable ? (
            <button
              type="button"
              className={styles.primary}
              disabled={pending}
              onClick={() =>
                send(
                  "update",
                  `Update the frame to software ${latest}? It installs in about a minute and goes back to ${version} on its own if anything goes wrong.`,
                )
              }
            >
              {`Update to ${latest}`}
            </button>
          ) : version ? (
            <span
              className={styles.deviceHelp}
            >{`Software is up to date (${version}).`}</span>
          ) : null}
          {ACTIONS.map((a) => (
            <button
              key={a.kind}
              type="button"
              className={styles.manageButton}
              disabled={pending}
              title={a.help}
              onClick={() => send(a.kind, a.confirm)}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
      {msg?.ok ? (
        <p className={styles.deviceHelp} role="status">
          {msg.ok}
        </p>
      ) : null}
      {msg?.error ? (
        <p className={styles.error} role="alert">
          {msg.error}
        </p>
      ) : null}
      {commands.length ? (
        <ul className={styles.wifiList} aria-label="Recent frame commands">
          {commands.map((c) => (
            <li key={c.id}>
              {`${KIND_NAMES[c.kind] ?? c.kind}: ${STATUS_NAMES[c.status] ?? c.status}${c.result ? ` (${c.result})` : ""} · ${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(c.created_at))}`}
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}
