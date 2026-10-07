/**
 * Encouraging messages for the kids' habit tracker (2026-10-07). For children about 2–8: praise
 * effort and specific actions, always positive (a light day gets encouragement, never judgement),
 * at most ~12 words so a parent can read it in one breath, no comparisons, no emoji (the frame
 * can't draw them). The bank is the default and the fallback for AI messages; every message,
 * from either source, must pass `kidSafe`.
 */
export type Band = "all" | "most" | "some" | "few";

export function bandOf(done: number, total: number): Band | null {
  if (!total || done <= 0) return null; // nothing ticked: no results page (maybe nobody used the chart)
  const r = done / total;
  return r >= 1 ? "all" : r >= 0.7 ? "most" : r >= 0.4 ? "some" : "few";
}

// {name} = the child's first name (or "you"); {step} = a step they did, lower-cased ("brush teeth"), {Step} capitalised.
const BANK: Record<Band, string[]> = {
  all: [
    "Every single step, {name}! You did it!",
    "All your stars, {name}! What a superstar!",
    "You finished everything! Plum is so proud of you.",
    "Wow, {name}, a full row of stars!",
    "All done, all by you! High five, {name}!",
    "Every step done. You worked so hard, {name}!",
    "A perfect routine! Plum is doing a happy dance.",
    "You did all of it, {name}. Amazing job!",
    "Star after star after star! Well done, {name}.",
    "Everything finished! What a proud moment!",
    "{name}, you did every step. That is fantastic!",
    "All your stars today! Plum says hooray!",
  ],
  most: [
    "So many stars, {name}! Even one for {step}.",
    "Almost every step! A shiny star for {step}.",
    "Nearly all done, {name}. Plum is proud of you!",
    "Look at all those stars, {name}!",
    "A star for {step}, {name}! So close to all.",
    "You did so much, {name}. Keep it up!",
    "Wonderful work! Just one more star next time.",
    "Big effort, {name}! {Step}: done!",
    "Lots of stars today. You are getting so good!",
    "Super job, {name}! Tomorrow, let's catch every star.",
  ],
  some: [
    "{Step}: done! Good job, {name}!",
    "You earned some stars, {name}. Let's get more tomorrow!",
    "A star for {step}! Every star counts.",
    "{Step}: done! Plum can't wait for tomorrow.",
    "A good start, {name}. Let's try one more step tomorrow.",
    "Stars are growing, {name}! Keep going.",
    "A big star for {step}, {name}!",
    "Tomorrow is a new chance for even more stars!",
  ],
  few: [
    "{Step}: done, {name}! That's a great start.",
    "One star at a time, {name}. Well done!",
    "A star for {step}! Let's try together tomorrow.",
    "Every star matters, {name}. Plum believes in you!",
    "Nice work, {name}! Tomorrow we'll do it together.",
    "You started, {name}, and that's brave. Well done!",
  ],
};

/** A stable pick for this routine and day (the same message all day, a new one tomorrow). */
export function bankMessage(opts: { band: Band; name: string | null; doneSteps: string[]; seed: string }): string {
  const list = BANK[opts.band];
  let h = 0;
  for (const c of opts.seed) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const step = (opts.doneSteps[h % Math.max(1, opts.doneSteps.length)] ?? "your steps").toLowerCase();
  const pick = list[h % list.length];
  const Step = step.charAt(0).toUpperCase() + step.slice(1);
  // Without a name, drop it ("Wow, a full row of stars!") rather than saying "you, you".
  const named = opts.name ? pick.replaceAll("{name}", opts.name) : pick.replace(/,\s*\{name\}/g, "").replace(/\{name\},\s*/g, "").replaceAll("{name}", "you");
  return tidy(named.replaceAll("{Step}", Step).replaceAll("{step}", step));
}

/** Capitalise a sentence that starts with "you" after name substitution, and squeeze spaces. */
function tidy(s: string) {
  const t = s.replace(/\s+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

// Words that judge, shame, compare or pressure: never in a message to a small child.
const NEGATIVE = /\b(bad|lazy|naughty|fail|failed|failure|disappoint\w*|should|shouldn't|didn't|did not|don't|do not|can't|cannot|won't|not|no|never|forgot|missed|only|lost|wrong|ashamed|shame|sad|angry|cry|punish\w*|lose|worse|worst|better than|sister|brother|other kids|hate|stupid|dumb|scary|monsters?|hurt|die|dead|kill)\b/i;
// Bank lines may say "can't wait": a phrase we wrote ourselves, allowed for bank messages only.
const BANK_OK = /can't wait/gi;

/** The checks every message must pass before a child sees it. */
export function kidSafe(msg: string, fromBank = false): boolean {
  let m = msg.trim().replace(/[‘’ʼ]/g, "'"); // curly apostrophes: "didn’t" is "didn't"
  if (fromBank) m = m.replace(BANK_OK, "");
  if (!m || m.length > 90) return false;
  if (m.split(/\s+/).length > 14) return false;
  if (NEGATIVE.test(m)) return false;
  if (/[^\p{L}\p{M}0-9 .,!?'\-–—:;]/u.test(m)) return false; // letters (incl. Zoë, José) and punctuation only: no emoji
  if (/https?:|www\.|@|#/.test(m)) return false;
  return true;
}
