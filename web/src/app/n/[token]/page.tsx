import type { Metadata } from "next";
import { activeLinkOwner } from "@/lib/notes";
import { FamilyNoteForm } from "./form";
import ui from "../../app/ui.module.css";

export const metadata: Metadata = { title: "Leave a note · Paperframe", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function FamilyNotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = !!(await activeLinkOwner(token)); // same check as posting
  return (
    <main style={{ maxWidth: 560, margin: "0 auto", padding: "40px 16px" }}>
      <div className={ui.page}>
        <section>
          <h1 className={ui.title}>Leave a note</h1>
          <p className={ui.lede}>{valid ? "It appears on the family's Paperframe within a minute." : "This link no longer works. Ask for a new one."}</p>
        </section>
        {valid ? <FamilyNoteForm token={token} /> : null}
      </div>
    </main>
  );
}
