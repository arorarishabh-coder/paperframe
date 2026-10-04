import { requirePageUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { noteUntil, noteWhen } from "@/lib/notes-text";
import { ensureSettings } from "@/lib/settings";
import { NotesBoard, type NoteRow } from "./notes-board";
import ui from "../ui.module.css";

export const metadata = { title: "Notes · Paperframe" };

export default async function NotesPage() {
  const { supabase, user } = await requirePageUser();
  const settings = await ensureSettings(user.id);
  const { data } = await supabase
    .from("notes")
    .select("id, body, author, via_link, created_at, expires_at")
    .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
    .order("created_at", { ascending: false })
    .limit(30);
  const notes: NoteRow[] = (data ?? []).map((n) => ({
    id: n.id,
    body: n.body,
    author: n.author,
    viaLink: n.via_link,
    when: noteWhen(n.created_at, settings.timezone),
    expires: n.expires_at ? noteUntil(n.expires_at, settings.timezone) : null,
  }));
  const { data: link } = await createAdminClient().from("note_links").select("created_at").eq("user_id", user.id).maybeSingle();
  const firstName = (user.user_metadata?.full_name as string | undefined)?.split(" ")[0] ?? "";
  const onFrame = settings.pages_enabled.includes("notes");

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Notes</h1>
        <p className={ui.lede}>
          Short notes for the frame. A new note shows on the frame within a minute and stays up for 5 minutes, then the Notes page joins the rotation. The newest four are shown.
          {onFrame ? "" : " The Notes page is switched off in Settings, so notes won't appear until you turn it on."}
        </p>
      </section>
      <NotesBoard notes={notes} defaultAuthor={firstName} hasLink={!!link} />
    </div>
  );
}
