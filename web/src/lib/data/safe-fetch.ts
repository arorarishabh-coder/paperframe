import "server-only";

/**
 * Fetch a URL that came from untrusted content (RSS items, feed images) with guard rails:
 * https only, host must be on an allow-list (the news sources and their image CDNs), each
 * redirect is re-checked, the body is size-capped while streaming, and the content type must match.
 */
export const NEWS_HOSTS = [
  "bbc.co.uk", "bbc.com", "bbci.co.uk",
  "npr.org", "nprstyle.org",
  "theguardian.com", "guim.co.uk",
  "techcrunch.com", "wp.com",
  "arstechnica.com", "arstechnica.net",
];

const UA = { "User-Agent": "Mozilla/5.0 (Paperframe e-ink frame; personal use)" };

export function allowedUrl(raw: string, hosts = NEWS_HOSTS): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return null;
    const h = u.hostname.toLowerCase();
    return hosts.some((d) => h === d || h.endsWith(`.${d}`)) ? u : null;
  } catch {
    return null;
  }
}

export async function safeFetch(
  raw: string,
  opts: { maxBytes: number; types: RegExp; timeoutMs?: number; hosts?: string[] },
): Promise<Buffer | null> {
  let url = allowedUrl(raw, opts.hosts);
  const deadline = AbortSignal.timeout(opts.timeoutMs ?? 12000);
  for (let hop = 0; url && hop < 4; hop++) {
    let res: Response;
    try {
      res = await fetch(url, { headers: UA, redirect: "manual", signal: deadline, cache: "no-store" });
    } catch {
      return null;
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get("location");
      url = next ? allowedUrl(new URL(next, url).toString(), opts.hosts) : null; // re-check every hop
      continue;
    }
    if (!res.ok || !opts.types.test(res.headers.get("content-type") ?? "")) return null;
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > opts.maxBytes) return null;
    // Stream with a hard cap so a lying or missing Content-Length can't exhaust memory.
    const reader = res.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > opts.maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }
  return null;
}
