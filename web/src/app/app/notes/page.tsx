import { requirePageUser } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { chatWhen, noteUntil, noteWhen } from "@/lib/notes-text";
import { ensureSettings } from "@/lib/settings";
import { NotesBoard, type NoteRow, type Person } from "./notes-board";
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
  // Family: one link per person, each with their conversation (all their notes + replies, newest 60).
  const admin = createAdminClient();
  const { data: members } = await admin.from("family_members").select("id, name, token_enc, revoked_at, created_at").eq("user_id", user.id).order("created_at");
  // Three queries in all, however many people: their notes, the replies, the drawings' links.
  const memberIds = (members ?? []).map((m) => m.id as string);
  const { data: famNotes } = memberIds.length
    ? await supabase.from("notes").select("id, member_id, body, author, doodle_path, created_at, seen_at").in("member_id", memberIds).order("created_at", { ascending: false }).limit(60 * memberIds.length)
    : { data: [] };
  type FamNote = { id: string; member_id: string; body: string; author: string | null; doodle_path: string | null; created_at: string; seen_at: string | null };
  const byMember = new Map<string, FamNote[]>();
  for (const n of (famNotes ?? []) as FamNote[]) {
    const list = byMember.get(n.member_id as string) ?? [];
    if (list.length < 60) list.push(n);
    byMember.set(n.member_id as string, list);
  }
  const shownNotes = [...byMember.values()].flat();
  const dPaths = shownNotes.map((n) => n.doodle_path).filter((x): x is string => !!x);
  const { data: dSigned } = dPaths.length ? await supabase.storage.from("photos").createSignedUrls(dPaths, 3600) : { data: [] };
  const dUrl = new Map((dSigned ?? []).filter((x) => x.signedUrl).map((x) => [x.path, x.signedUrl]));
  const { data: famReplies } = shownNotes.length ? await supabase.from("note_replies").select("note_id, body, author, created_at").in("note_id", shownNotes.map((n) => n.id)).order("created_at") : { data: [] };
  const people: Person[] = (members ?? []).map((m) => {
    const list = byMember.get(m.id as string) ?? [];
    const reps = (famReplies ?? []).filter((r) => list.some((n) => n.id === r.note_id));
    const lastAt = [...list.map((n) => n.created_at as string), ...reps.map((r) => r.created_at as string)].sort().at(-1) ?? null;
    return {
      id: m.id,
      name: m.name,
      linkOn: !m.revoked_at,
      canCopy: !m.revoked_at && !!m.token_enc,
      last: lastAt ? chatWhen(lastAt, settings.timezone) : null,
      lastAt,
      messages: [...list].reverse().map((n) => ({
        id: n.id,
        text: n.body,
        author: n.author && n.author !== m.name ? n.author : null,
        drawing: !!n.doodle_path,
        doodleUrl: n.doodle_path ? (dUrl.get(n.doodle_path) ?? null) : null,
        when: chatWhen(n.created_at, settings.timezone),
        seen: n.seen_at ? chatWhen(n.seen_at, settings.timezone) : null,
        replies: reps.filter((r) => r.note_id === n.id).map((r) => ({ body: r.body, author: r.author, when: chatWhen(r.created_at, settings.timezone) })),
      })),
    };
  });
  people.sort((a, b) => (b.lastAt ?? "").localeCompare(a.lastAt ?? ""));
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
      <NotesBoard notes={(active ?? []).map(row)} history={(past ?? []).map(row)} defaultAuthor={firstName} people={people} />
    </div>
  );
}
