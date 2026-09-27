/* eslint-disable @next/next/no-img-element -- these are the exact panel PNGs; next/image would re-encode them */
import { sampleInputs, stressInputs } from "@/render/fixtures";

export const dynamic = "force-dynamic";
export const metadata = { title: "Paperframe · Panel preview" };

const sections = [
  { title: "Sample pages", note: "Sample data from the design file — what the frame shows.", names: Object.keys(sampleInputs()) },
  { title: "Stress cases", note: "Long text, extreme numbers and empty data. Nothing should be cut mid-line or run off the edge.", names: Object.keys(stressInputs()) },
];

export default function PreviewPage() {
  return (
    // Explicit colours: the starter stylesheet flips to a dark theme, which hid this page's text.
    <div style={{ minHeight: "100vh", background: "#D8D6D1", color: "#111", colorScheme: "light" }}>
    <main style={{ maxWidth: 1760, margin: "0 auto", padding: "32px 16px 64px", fontFamily: "Georgia, serif" }}>
      <h1 style={{ fontSize: 32, fontWeight: 400, margin: "0 0 4px" }}>Panel preview</h1>
      <p style={{ margin: "0 0 32px", color: "#333" }}>
        Exact 800×480 black-and-white images the e-ink frame will display. Each is rendered fresh on load; open one to see it at 1:1.
      </p>
      {sections.map((s) => (
        <section key={s.title} style={{ marginBottom: 48 }}>
          <h2 style={{ fontSize: 22, fontWeight: 400, margin: "0 0 4px" }}>{s.title}</h2>
          <p style={{ margin: "0 0 16px", color: "#333" }}>{s.note}</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 420px), 1fr))", gap: 24 }}>
            {s.names.map((name) => (
              <figure key={name} style={{ margin: 0, minWidth: 0 }}>
                <a href={`/api/preview/${name}`} target="_blank" rel="noreferrer">
                  <img
                    src={`/api/preview/${name}`}
                    alt={`${name} page`}
                    width={800}
                    height={480}
                    style={{ width: "100%", height: "auto", display: "block", border: "12px solid #1c1c1c", borderRadius: 8, background: "#fff", boxSizing: "border-box" }}
                  />
                </a>
                <figcaption style={{ marginTop: 8, fontSize: 15 }}>{name}</figcaption>
              </figure>
            ))}
          </div>
        </section>
      ))}
    </main>
    </div>
  );
}
