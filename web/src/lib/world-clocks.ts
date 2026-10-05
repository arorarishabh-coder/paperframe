/** World Clock places: validation (shared by Settings and the server) and per-place text. */
export const WORLD_MAX = 6;
export type WorldClock = { label: string; tz: string };

export function validZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Browsers list some zones by old names (ICU/CLDR); newer Debian (the frames' OS) only knows the
 * current IANA ones unless tzdata-legacy is installed. Store and send the current names.
 */
const CURRENT: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Dacca": "Asia/Dhaka",
  "Asia/Thimbu": "Asia/Thimphu",
  "Asia/Ulan_Bator": "Asia/Ulaanbaatar",
  "Asia/Macao": "Asia/Macau",
  "Europe/Kiev": "Europe/Kyiv",
  "Europe/Uzhgorod": "Europe/Kyiv",
  "Europe/Zaporozhye": "Europe/Kyiv",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Catamarca": "America/Argentina/Catamarca",
  "America/Cordoba": "America/Argentina/Cordoba",
  "America/Jujuy": "America/Argentina/Jujuy",
  "America/Mendoza": "America/Argentina/Mendoza",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Louisville": "America/Kentucky/Louisville",
  "America/Godthab": "America/Nuuk",
  "America/Coral_Harbour": "America/Atikokan",
  "Africa/Asmera": "Africa/Asmara",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
};
export const currentZone = (tz: string) => CURRENT[tz] ?? tz;

/** "America/Los_Angeles" → "Los Angeles". */
export function cityOf(tz: string): string {
  return (tz.split("/").pop() ?? tz).replace(/_/g, " ");
}

/** Only well-formed places, at most six (the column is user-editable through Settings only). */
export function cleanWorldClocks(raw: unknown): WorldClock[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((w): w is WorldClock => !!w && typeof w === "object" && validZone((w as WorldClock).tz))
    .slice(0, WORLD_MAX)
    .map((w) => ({ tz: currentZone(w.tz), label: (typeof w.label === "string" && w.label.trim() ? w.label.trim() : cityOf(currentZone(w.tz))).slice(0, 30) }));
}

/** Minutes east of UTC for `tz` at `at`. */
function offsetMin(tz: string, at: Date): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(at.getTime() / 60000) * 60000) / 60000);
}

/** "+5 h 30 m", "−2 h", or "Same time" relative to the frame's home zone. */
export function offsetText(tz: string, home: string, at: Date): string {
  const d = offsetMin(tz, at) - offsetMin(home, at);
  if (d === 0) return tz === home ? "Home" : "Same time";
  const sign = d > 0 ? "+" : "−";
  const h = Math.floor(Math.abs(d) / 60);
  const m = Math.abs(d) % 60;
  return `${sign}${h ? `${h} h` : ""}${h && m ? " " : ""}${m ? `${m} m` : ""}`;
}

export function worldPlace(w: WorldClock, home: string, at: Date) {
  const t = new Intl.DateTimeFormat("en-US", { timeZone: w.tz, hour: "numeric", minute: "2-digit" }).formatToParts(at);
  const get = (type: string) => t.find((x) => x.type === type)?.value ?? "";
  return {
    label: w.label,
    tz: w.tz,
    time: `${get("hour")}:${get("minute")}`,
    ampm: get("dayPeriod"),
    date: new Intl.DateTimeFormat("en-US", { timeZone: w.tz, weekday: "short", month: "short", day: "numeric" }).format(at),
    offset: offsetText(w.tz, home, at),
  };
}
