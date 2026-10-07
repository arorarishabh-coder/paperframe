"use client";

import { useState, useTransition } from "react";
import { addLot, deleteLot, setLotHidden, updateLot, type LotInput } from "./actions";
import { refreshMyPrices } from "../live-actions";
import ui from "../ui.module.css";
import styles from "./portfolio.module.css";

export type Lot = {
  id: string;
  ticker: string;
  shares: number;
  cost_basis: number | null;
  account_label: string | null;
  hidden: boolean;
  synced: boolean; // from Schwab: only Hide/Show here
  offFrame: boolean; // a manual holding while Schwab is connected
  name: string | null;
  last: number | null;
  prev_close: number | null;
};

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: n >= 1000 ? 0 : 2 });
const pct = (n: number) => `${n >= 0 ? "▲" : "▼"} ${Math.abs(n).toFixed(2)}%`;
const blank: LotInput = { ticker: "", shares: "", cost_basis: "", account_label: "" };
const toInput = (l: Lot): LotInput => ({ ticker: l.ticker, shares: String(l.shares), cost_basis: l.cost_basis == null ? "" : String(l.cost_basis), account_label: l.account_label ?? "" });

export function Holdings({ lots, asOf }: { lots: Lot[]; asOf: string | null }) {
  // "Hide" only keeps a holding off the frame; it still counts toward what you own.
  // While Schwab is connected the manual holdings aren't counted (they're not on the frame either).
  const shown = lots.filter((l) => l.last != null && !l.offFrame);
  const total = shown.reduce((s, l) => s + l.shares * (l.last ?? 0), 0);
  const day = shown.reduce((s, l) => s + l.shares * ((l.last ?? 0) - (l.prev_close ?? l.last ?? 0)), 0);
  const priced = lots.some((l) => l.last != null);

  return (
    <>
      <section className={ui.card} aria-labelledby="sum-h">
        <div className={ui.cardHead}>
          <h2 id="sum-h" className={ui.cardTitle}>
            Summary
          </h2>
          {lots.length ? <RefreshPrices /> : null}
        </div>
        {priced ? (
          <div className={styles.summary}>
            <span className={styles.total}>{money(total)}</span>
            <span>
              {day >= 0 ? "+" : "−"}
              {money(Math.abs(day))} today{total ? ` (${pct((day / (total - day)) * 100)})` : ""}
            </span>
            {asOf ? <span className={ui.fine}>Prices as of {new Date(asOf).toLocaleString()}</span> : null}
          </div>
        ) : (
          <p className={ui.help}>
            {lots.length ? "Prices arrive with the next update (every 30 minutes while markets are open), or tap Refresh prices." : "Add your first holding below. Totals and daily change appear once prices are in."}
          </p>
        )}
      </section>

      <section className={ui.card} aria-labelledby="hold-h">
        <div className={ui.cardHead}>
          <h2 id="hold-h" className={ui.cardTitle}>
            Holdings
          </h2>
          <span className={ui.fine}>{lots.length ? `${lots.length} holding${lots.length === 1 ? "" : "s"}` : ""}</span>
        </div>
        {lots.length ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Ticker</th>
                  <th scope="col">Account</th>
                  <th scope="col" className={styles.num}>
                    Shares
                  </th>
                  <th scope="col" className={styles.num}>
                    Avg cost
                  </th>
                  <th scope="col" className={styles.num}>
                    Price
                  </th>
                  <th scope="col" className={styles.num}>
                    Value
                  </th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {lots.map((l) => (
                  <LotRow key={l.id} lot={l} />
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
        <LotForm />
      </section>
    </>
  );
}

function LotRow({ lot }: { lot: Lot }) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) =>
    start(async () => {
      const r = await fn();
      setError(r.error ?? null);
    });

  if (editing) {
    return (
      <tr>
        <td colSpan={7}>
          <LotForm
            initial={toInput(lot)}
            submitLabel="Save holding"
            onSubmit={async (v) => {
              const r = await updateLot(lot.id, v);
              if (!r.error) setEditing(false);
              return r;
            }}
            onCancel={() => setEditing(false)}
          />
        </td>
      </tr>
    );
  }
  const value = lot.last != null ? lot.shares * lot.last : null;
  const change = lot.last != null && lot.prev_close ? ((lot.last - lot.prev_close) / lot.prev_close) * 100 : null;
  return (
    <tr className={lot.hidden ? styles.hidden : undefined} aria-busy={pending}>
      <th scope="row">
        <span className={styles.ticker}>{lot.ticker}</span>
        {lot.name ? <span className={ui.fine}> {lot.name}</span> : null}
        {lot.hidden ? <span className={ui.fine}> · hidden from frame</span> : lot.offFrame ? <span className={ui.fine}> · not on the frame while Schwab is connected</span> : null}
        {error ? (
          <span className={ui.error} role="alert">
            {error}
          </span>
        ) : null}
      </th>
      <td data-label="Account">{lot.account_label ?? <span className={ui.fine}>—</span>}</td>
      <td className={styles.num} data-label="Shares">{lot.shares.toLocaleString("en-US", { maximumFractionDigits: 6 })}</td>
      <td className={styles.num} data-label="Avg cost">{lot.cost_basis != null ? money(lot.cost_basis) : <span className={ui.fine}>—</span>}</td>
      <td className={styles.num} data-label="Price">
        {lot.last != null ? money(lot.last) : <span className={ui.fine}>—</span>}
        {change != null ? <div className={ui.fine}>{pct(change)}</div> : null}
      </td>
      <td className={styles.num} data-label="Value">{value != null ? money(value) : <span className={ui.fine}>—</span>}</td>
      <td className={styles.actions}>
        {lot.synced ? null : (
          <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => setEditing(true)}>
            Edit
          </button>
        )}
        <button type="button" className={ui.btnSmall} disabled={pending} onClick={() => run(() => setLotHidden(lot.id, !lot.hidden))}>
          {lot.hidden ? "Show" : "Hide"}
        </button>
        {lot.synced ? null : (
        <button
          type="button"
          className={ui.btnSmall}
          disabled={pending}
          onClick={() => {
            if (confirm(`Delete ${lot.ticker}${lot.account_label ? ` (${lot.account_label})` : ""}?`)) run(() => deleteLot(lot.id));
          }}
        >
          Delete
        </button>
        )}
      </td>
    </tr>
  );
}

function LotForm({
  initial = blank,
  submitLabel = "Add holding",
  onSubmit = addLot,
  onCancel,
}: {
  initial?: LotInput;
  submitLabel?: string;
  onSubmit?: (v: LotInput) => Promise<{ error?: string }>;
  onCancel?: () => void;
}) {
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const set = (k: keyof LotInput, val: string) => setV((p) => ({ ...p, [k]: val }));

  return (
    <form
      className={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await onSubmit(v);
          if (r.error) setError(r.error);
          else {
            setError(null);
            if (!onCancel) setV(blank);
          }
        });
      }}
    >
      <label className={ui.field}>
        <span className={ui.fieldLabel}>Ticker</span>
        <input className={ui.input} value={v.ticker} onChange={(e) => set("ticker", e.target.value.toUpperCase())} placeholder="e.g. AAPL" maxLength={10} autoCapitalize="characters" required />
      </label>
      <label className={ui.field}>
        <span className={ui.fieldLabel}>Shares</span>
        <input className={ui.input} value={v.shares} onChange={(e) => set("shares", e.target.value)} inputMode="decimal" placeholder="e.g. 10" required />
      </label>
      <label className={ui.field}>
        <span className={ui.fieldLabel}>Avg cost / share (optional)</span>
        <input className={ui.input} value={v.cost_basis} onChange={(e) => set("cost_basis", e.target.value)} inputMode="decimal" placeholder="e.g. 150.00" />
      </label>
      <label className={ui.field}>
        <span className={ui.fieldLabel}>Account (optional)</span>
        <input className={ui.input} value={v.account_label} onChange={(e) => set("account_label", e.target.value)} placeholder="e.g. Roth IRA" maxLength={30} />
      </label>
      <div className={ui.row} style={{ alignSelf: "end" }}>
        <button type="submit" className={ui.btn} disabled={pending || !v.ticker || !v.shares}>
          {pending ? "Saving…" : submitLabel}
        </button>
        {onCancel ? (
          <button type="button" className={ui.link} onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </div>
      {error ? (
        <p className={ui.error} role="alert" style={{ gridColumn: "1 / -1" }}>
          {error}
        </p>
      ) : null}
    </form>
  );
}

function RefreshPrices() {
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <span className={ui.row}>
      {msg && !pending ? (
        <span className={ui.fine} role="status">
          {msg}
        </span>
      ) : null}
      <button
        type="button"
        className={ui.btnSmall}
        disabled={pending}
        onClick={() =>
          start(async () => {
            const r = await refreshMyPrices();
            setMsg(r.error ?? (r.data?.failed ? `Updated (${r.data.failed} symbol${r.data.failed === 1 ? "" : "s"} not found).` : "Updated."));
          })
        }
      >
        {pending ? "Refreshing…" : "Refresh prices"}
      </button>
    </span>
  );
}
