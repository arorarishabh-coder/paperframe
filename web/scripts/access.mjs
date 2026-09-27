// Manage who may sign in (invite-only).  npm run access -- list | add <email> [note] | remove <email>
// Emails in ADMIN_EMAILS (web/.env.local) are always allowed and don't need adding.
import pg from "pg";
import { dbUrl } from "./db/env.mjs";

const [cmd = "list", emailArg, ...noteParts] = process.argv.slice(2);
const email = emailArg?.trim().toLowerCase();
const c = new pg.Client({ connectionString: dbUrl(), ssl: { rejectUnauthorized: false } });
await c.connect();
try {
  if (cmd === "add" && email?.includes("@")) {
    await c.query("insert into allowed_emails (email, note) values ($1, $2) on conflict (email) do update set note = excluded.note", [email, noteParts.join(" ") || null]);
    console.log(`added ${email}: they can now sign in with Google`);
  } else if (cmd === "remove" && email) {
    const r = await c.query("delete from allowed_emails where email = $1", [email]);
    console.log(r.rowCount ? `removed ${email}: they can no longer sign in` : `${email} was not on the list`);
  } else if (cmd === "list") {
    const r = await c.query("select email, note, added_at from allowed_emails order by added_at");
    console.log(r.rows.length ? r.rows.map((x) => `${x.email}${x.note ? `  (${x.note})` : ""}`).join("\n") : "(no invited emails yet; ADMIN_EMAILS are always allowed)");
  } else {
    console.log("usage: npm run access -- list | add <email> [note] | remove <email>");
    process.exitCode = 1;
  }
} finally {
  await c.end();
}
