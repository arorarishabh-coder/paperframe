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
  const now = new Date().toISOString();
  const cols = "id, body, author, via_link, created_at, expires_at, removed_at, saved, doodle_path, seen_at";
  const [{ data: active }, { data: past }] = await Promise.all([
    supabase.from("notes").select(cols).is("removed_at", null).or(`expires_at.is.null,expires_at.gt.${now}`).order("created_at", { ascending: false }).limit(30),
    supabase.from("notes").select(cols).or(`removed_at.not.is.null,expires_at.lte.${now}`).order("saved", { ascending: false }).order("created_at", { ascending: false }).limit(40),
  ]);
  // Drawings: short-lived signed links to the owner's own files (owner-read storage policy).
  const paths = [...(active ?? []), ...(past ?? [])].map((n) => n.doodle_path).filter((p): p is string => !!p);
  const { data: signed } = paths.length ? await supabase.storage.from("photos").createSignedUrls(paths, 3600) : { data: [] };
  const urlOf = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
  // Replies (two-way notes): the household's answers, shown under each note.
  const ids = [...(active ?? []), ...(past ?? [])].map((n) => n.id);
  const { data: replyRows } = ids.length ? await supabase.from("note_replies").select("note_id, body, author, created_at").in("note_id", ids).order("created_at") : { data: [] };
  const repliesOf = new Map<string, NoteRow["replies"]>();
  for (const r of replyRows ?? []) repliesOf.set(r.note_id, [...(repliesOf.get(r.note_id) ?? []), { body: r.body, author: r.author, when: noteWhen(r.created_at, settings.timezone) }]);
  const row = (n: NonNullable<typeof active>[number]): NoteRow => ({
    id: n.id,
    body: n.body,
    author: n.author,
    viaLink: n.via_link,
    when: noteWhen(n.created_at, settings.timezone),
    expires: n.expires_at ? noteUntil(n.expires_at, settings.timezone) : null,
    saved: n.saved,
    doodle: n.doodle_path ? (urlOf.get(n.doodle_path) ?? null) : null,
    hasDoodle: !!n.doodle_path,
    seen: n.seen_at ? noteWhen(n.seen_at, settings.timezone) : null,
    replies: repliesOf.get(n.id) ?? [],
  });
  const { data: link } = await createAdminClient().from("note_links").select("created_at").eq("user_id", user.id).maybeSingle();
  const firstName = (user.user_metadata?.full_name as string | undefined)?.split(" ")[0] ?? "";
  const onFrame = settings.pages_enabled.includes("notes");

  return (
    <div className={ui.page}>
      <section>
        <h1 className={ui.title}>Notes</h1>
        <p className={ui.lede}>
          Short notes and drawings for the frame. A new one shows on the frame within a minute and stays up for 5 minutes, then the Notes page joins the rotation. The newest four are shown.
          {onFrame ? "" : " The Notes page is switched off in Settings, so notes won't appear until you turn it on."}
        </p>
      </section>
      <NotesBoard notes={(active ?? []).map(row)} history={(past ?? []).map(row)} defaultAuthor={firstName} hasLink={!!link} />
    </div>
  );
}
