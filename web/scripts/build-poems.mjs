// Builds src/lib/poems-data.ts (Poem of the day) from PoetryDB downloads.
// Run once by hand; the frame never calls PoetryDB.
//   1. Download into a folder:  curl https://poetrydb.org/author/<Name>  -> a_<Name>.json
//                               curl https://poetrydb.org/linecount/<n>  -> l<n>.json  (n = 4..16)
//   2. node scripts/build-poems.mjs <folder>
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const D = process.argv[2];
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/lib/poems-data.ts");
if (!D) throw new Error("usage: node scripts/build-poems.mjs <download folder>");

// Every poem that fits one page: 4-16 lines of text, no line over 64 characters.
const seen = new Set();
const cand = [];
for (const f of fs.readdirSync(D).filter((f) => /^(a_|l)\w*\.json$/.test(f))) {
  let j;
  try { j = JSON.parse(fs.readFileSync(path.join(D, f), "utf8")); } catch { continue; }
  if (!Array.isArray(j)) continue;
  for (const p of j) {
    const k = `${p.author}|${p.title}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const lines = p.lines.map((l) => l.replace(/\s+$/, ""));
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    while (lines.length && !lines[0].trim()) lines.shift();
    const text = lines.filter((l) => l.trim());
    if (text.length < 4 || text.length > 16 || lines.length > 20) continue;
    if (Math.max(...lines.map((l) => l.trim().length)) > 64) continue;
    cand.push({ author: p.author, title: p.title, lines });
  }
}

// Chosen by hand. "#" = title prefix.
const P = {
  "Emily Dickinson": ["I'm nobody!  Who are you?", "Success is counted sweetest", "If I can stop one heart from breaking", "A wounded deer leaps highest", "Much madness is divinest sense", "The soul selects her own society", "I taste a liquor never brewed", "I had no time to hate, because", "Have you got a brook in your little heart", "Come slowly, Eden!", "The murmur of a bee", "The pedigree of honey", "Some keep the Sabbath going to church", "The bee is not afraid of me", "A drop fell on the apple tree", "Presentiment is that long shadow on the lawn", "The mountain sat upon the plain", "Apparently with no surprise", "The morns are meeker than they were", "The sky is low, the clouds are mean", "There's a certain slant of light", "I never saw a moor", "The bustle in a house", "The daisy follows soft the sun", "Hope is the thing with feathers", "I like to see it lap the miles", "A thought went up my mind to-day", "God gave a loaf to every bird", "Faith is a fine invention", "Unto my books so good to turn", "Wild nights! Wild nights!", "Will there really be a morning?", "At half-past three a single bird", "A route of evanescence", "The skies can't keep their secret!", "A spider sewed at night", "Nature rarer uses yellow", "How happy is the little stone", "She sweeps with many-colored brooms", "Farther in summer than the birds", "As imperceptibly as grief", "God made a little gentian", "Besides the autumn poets sing", "I have not told my garden yet", "A word is dead", "How still the bells in steeples stand", "My life closed twice before its close", "We never know how high we are", "There is no frigate like a book", "The brain is wider than the sky", "The past is such a curious creature", "You cannot put a fire out", "Split the lark and you'll find the music", "My friend must be a bird", "We like March, his shoes are purple", "Morning is the place for dew", "To make a prairie it takes a clover and one bee,", "The spider as an artist", "The bat is dun with wrinkled wings", "This world is not conclusion", "Water is taught by thirst", "The soul should always stand ajar", "Before you thought of spring", "An altered look about the hills", "A lady red upon the hill", "Not knowing when the dawn will come", "Who robbed the woods", "Two butterflies went out at noon", "The robin is the one", "I stepped from plank to plank", "Forbidden fruit a flavor has", "I heard a fly buzz when I died", "I died for beauty, but was scarce", "Exultation is the going", "Prayer is the little implement", "Remorse is memory awake", "Heart, we will forget him!", "A sepal, petal, and a thorn", "Sweet is the swamp with its secrets", "The cricket sang"],
  "William Shakespeare": ["Orpheus with his Lute Made Trees", ...[12, 18, 29, 30, 33, 55, 60, 64, 65, 71, 73, 94, 104, 106, 107, 116, 129, 130, 138, 146].map((n) => `#Sonnet ${n}:`)],
  "William Blake": ["London", "A Poison Tree", "The Blossom", "Laughing Song", "Nurse's Song", "The Clod and the Pebble", "The Sick Rose", "Infant Joy", "Infant Sorrow", "Ah Sunflower", "The Lily", "The Shepherd", "A Divine Image", "My Pretty Rose Tree"],
  "John Keats": ["On First Looking into Chapman's Homer", "Bright Star, Would I Were Steadfast As Thou Art", "To Homer", "Written on a Summer Evening", "To My Brothers", "Happy Is England! I Could Be Content"],
  "Percy Bysshe Shelley": ["Ozymandias", "Love's Philosophy", "To the Moon", "Time", "A Lament", "To-Morrow", "Good-Night", "A Dirge", "The Waning Moon", "Sonnet: England in 1819", "To the Nile", "On a Faded Violet", "The World's Wanderers", "Death", "The Past", "To Wordsworth"],
  "Gerard Manley Hopkins": ["Pied Beauty", "Spring and Fall: To a Young Child", "Heaven--Haven: A Nun Takes the Veil", "Moonless darkness stands between"],
  "Lord Alfred Tennyson": ["Spring", "Cradle Song", "Move Eastward, Happy Earth", "A Farewell", "O Beauty, Passing Beauty!"],
  "Christina Rossetti": ["A Birthday", "From Sunset to Star Rise", "Later life"],
  "Edward Thomas": ["Adlestrop", "Tall Nettles", "Thaw", "The Owl", "Snow", "Cock-Crow", "Digging", "The Cherry Trees", "It Rains", "Like the Touch of Rain", "Swedes", "Sowing", "The New House", "A Cat", "Birds' Nests", "Two Pewits", "July", "The Combe", "Fifty Faggots", "But These Things Also", "In Memoriam (Easter, 1915)", "First Known When Lost"],
  "John Clare": ["Young Lambs", "Winter Walk", "Sudden Shower", "Evening Primrose", "Signs of Winter", "Emmonsail's Heath in Winter", "The Thrush's Nest", "Early Nightingale", "Field Path", "The Vixen", "The Yellowhammer", "Early Spring", "The Ants", "Nightwind", "The Flood", "Firwood", "Spring's Messengers", "The Maple Tree"],
  "Robert Louis Stevenson": ["Bed in Summer", "Autumn Fires", "The Moon", "The Flowers", "Farewell to the Farm", "To My Mother", "Spring Song", "In the Green and Gallant Spring"],
  "Henry Wadsworth Longfellow": ["The Sound of the Sea", "The Rainy Day", "Nature", "Autumn", "The Evening Star", "Holidays", "Loss and Gain"],
  "Robert Herrick": ["To the Virgins, to Make Much of Time", "Grace for a Child", "To Music", "The Primrose", "How Springs Came First", "Why Flowers Change Colour", "Upon Roses", "To Enjoy the Time", "To Heaven", "The Succession of the Four Sweet Months", "A Lyric to Mirth"],
  "Robert Burns": ["A Red, Red Rose", "Song: My Wife’s a winsome wee thing", "Song: The Winter of Life", "Epitaph on a Lap-dog", "Lines to an Old Sweetheart"],
  "Edgar Allan Poe": ["Sonnet: To Science", "To Helen", "Silence", "A Dream", "To the River", "An Enigma"],
  "John Donne": ["Holy Sonnet X: Death Be Not Proud", "Holy Sonnet VII: At the Round Earth's Imagined Corners Blow", "Holy Sonnet V: I Am a Little World Made Cunningly"],
  "Ben Jonson": ["It Is Not Growing Like a Tree", "Song to Celia - II"],
  "Sir Walter Raleigh": ["Life"],
  "Robert Browning": ["My Star", "Memorabilia", "Apparitions"],
  "Emily Bronte": ["The Night is Darkening Around Me", "'Tis moonlight, summer moonlight", "Love and Friendship"],
  "Rupert Brooke": ["The Soldier", "A Memory", "Beauty and Beauty", "Sonnet Reversed"],
  "Samuel Coleridge": ["Work Without Hope", "What Is Life?", "Something Childish, but Very Natural"],
  "Stephen Crane": ["I was in the darkness", "In a lonely place,", "Once I saw mountains angry", "Places among the stars", "Ay, workman, make me a dream,", "\"I have heard the sunset song of the birches,\"", "There was a man who lived a life of fire"],
  "Thomas Hood": ["Time of Roses"],
  "Wilfred Owen": ["Winter Song"],
  "William Ernest Henley": ["The Rain and the Wind", "Madam Life's a Piece in Bloom", "O Gather Me the Rose"],
  "Paul Laurence Dunbar": ["Summer in the South", "Encouraged", "Life's Tragedy"],
  "Helen Hunt Jackson": ["January", "March", "April", "May", "June", "July", "November"].map((m) => `A Calendar of Sonnets: ${m}`),
  "Emma Lazarus": ["Success", "Life and Art"],
  "Joyce Kilmer": ["Trees", "Thanksgiving"],
  "Elizabeth Barrett Browning": ["#Sonnet 21", "#Sonnet 22", "#Sonnet 33", "#Sonnet 38", "#Sonnet 44"],
  "William Allingham": ["Late Autumn", "In a Spring Grove", "A Memory", "On a Forenoon of Spring"],
  "Edward Lear": ["There Was an Old Man in a Tree"],
  "George Herbert": ["Easter Song", "Prayer"],
  "Oscar Wilde": ["Easter Day"],
};
const AUTHOR = { "Lord Alfred Tennyson": "Alfred, Lord Tennyson", "Samuel Coleridge": "Samuel Taylor Coleridge", "Emily Bronte": "Emily Brontë" };

const picked = [];
const missing = [];
for (const [author, titles] of Object.entries(P)) {
  for (const t of titles) {
    const p = cand.find((c) => c.author === author && (t.startsWith("#") ? c.title.startsWith(t.slice(1)) : c.title === t));
    if (!p) { missing.push(`${author}: ${t}`); continue; }
    const title =
      author === "William Shakespeare" && /^Sonnet \d+/.test(p.title) ? p.title.split(":")[0]
      : author === "Elizabeth Barrett Browning" ? `Sonnets from the Portuguese, ${Number(p.title.match(/Sonnet (\d+)/)[1])}`
      : author === "John Donne" ? p.title.split(":")[0]
      : p.title.replace(/\s+/g, " ").replace(/--/g, "-").trim();
    // Keep stanza breaks (blank lines) and a single indent; squash runs of spaces inside a line.
    // Gutenberg typography: "--" becomes a dash, "I 've" becomes "I've", an all-caps first word ("YES.") is cased.
    const lines = p.lines.map((l, i) => {
      const indent = /^\s{2,}\S/.test(l) ? "  " : "";
      let s = l.trim().replace(/\s{2,}/g, " ").replace(/\s*--\s*/g, "—").replace(/(\w) ('(?:ve|t|s|d|ll|re|m))\b/g, "$1$2");
      if (i === 0) s = s.replace(/^([A-Z])([A-Z]+)\b/, (_, a, b) => a + b.toLowerCase());
      return indent + s;
    });
    picked.push({ author: AUTHOR[author] ?? author, title, lines });
  }
}

// Spread each poet through the year so the same voice doesn't come on consecutive days.
const total = picked.length;
const slots = new Array(total).fill(null);
const groups = Object.values(Object.groupBy(picked, (p) => p.author)).sort((a, b) => b.length - a.length);
for (const g of groups) {
  const step = total / g.length;
  let pos = 0;
  for (const p of g) {
    let i = Math.floor(pos) % total;
    while (slots[i]) i = (i + 1) % total;
    slots[i] = p;
    pos += step;
  }
}
// A season in the title: only shown in that season (no "Signs of Winter" in July).
const SEASON = [
  [/winter|snow|thaw|january|november|christmas/i, "winter"],
  [/autumn|fall\b|faggots/i, "autumn"],
  [/spring|march|april|\bmay\b|lambs|easter|primrose|cherry|nightingale|sowing/i, "spring"],
  [/summer|june|july/i, "summer"],
];
const out = slots.map((p) => {
  const s = SEASON.find(([re]) => re.test(p.title));
  return s ? { ...p, season: s[1] } : p;
});

const body = `/**
 * Poem of the day: ${out.length} short public-domain poems (all published before 1930), text from PoetryDB
 * (poetrydb.org, itself from Project Gutenberg), chosen by hand to fit one frame page (4-16 lines).
 * Generated by scripts/build-poems.mjs; don't edit by hand.
 */
export type Poem = { author: string; title: string; lines: string[]; season?: "winter" | "spring" | "summer" | "autumn" };

export const POEMS: Poem[] = [
${out.map((p) => `  ${JSON.stringify(p)},`).join("\n")}
];
`;
fs.writeFileSync(OUT, body);
console.log(`wrote ${out.length} poems to ${OUT}`);
if (missing.length) console.log(`missing ${missing.length}:\n${missing.join("\n")}`);
