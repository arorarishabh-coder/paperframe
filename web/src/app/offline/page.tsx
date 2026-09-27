export const metadata = { title: "Offline · Paperframe" };

export default function Offline() {
  return (
    <main style={{ minHeight: "100svh", display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
      <div style={{ display: "grid", gap: 12, maxWidth: 420 }}>
        <div className="label">Paperframe</div>
        <hr className="rule" />
        <h1 style={{ fontSize: 34, fontWeight: 400 }}>You&apos;re offline</h1>
        <p style={{ color: "var(--ink-2)" }}>
          Your frame keeps showing its saved pages. Reconnect to change settings or add photos.
        </p>
      </div>
    </main>
  );
}
