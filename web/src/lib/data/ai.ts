import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";

/**
 * Claude for the frame's words: the weather outlook, photo captions and news digests.
 * Haiku 4.5 (user's choice: fast and inexpensive for short text). Every call returns
 * schema-validated JSON, and prompts forbid adding facts not present in the input.
 */
const MODEL = "claude-haiku-4-5";

let client: Anthropic | null = null;
function ai(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");
  client ??= new Anthropic(); // SDK retries 429/5xx/connection errors twice by default
  return client;
}

async function parse<T extends z.ZodType>(schema: T, params: { system: string; content: Anthropic.MessageParam["content"]; maxTokens: number }): Promise<z.infer<T>> {
  const res = await ai().messages.parse({
    model: MODEL,
    max_tokens: params.maxTokens,
    system: params.system,
    messages: [{ role: "user", content: params.content }],
    output_config: { format: zodOutputFormat(schema) },
  });
  if (res.stop_reason === "refusal") throw new Error("model declined the request");
  if (!res.parsed_output) throw new Error(`no structured output (stop_reason=${res.stop_reason})`);
  return res.parsed_output;
}

// ---------------------------------------------------------------- weather
const WeatherText = z.object({
  // Models count words far more reliably than characters: 3–6 words always fits the frame line.
  outlook: z.string().describe("3 to 6 words for the frame, e.g. 'Foggy, clearing by 11 AM' or 'Hot, storms after 4 PM'"),
  brief: z.string().describe("At most 60 words: practical, local; one sentence on what to wear, being outdoors, and air quality"),
});
export type WeatherText = z.infer<typeof WeatherText>;

export async function weatherText(facts: string): Promise<WeatherText> {
  const out = await parse(WeatherText, {
    system:
      "You write the weather line for a calm e-ink wall frame. Use only the forecast data given. Plain words, no emoji, no exclamation marks, no invented details. Times in 12-hour format like '2 PM'.",
    content: facts,
    maxTokens: 400,
  });
  return { outlook: fitLine(out.outlook, 46), brief: clipWords(out.brief, 60) };
}

// ---------------------------------------------------------------- captions
const Caption = z.object({
  subject: z.enum(["people", "landscape", "food", "other"]),
  caption: z.string().describe("One original line, at most 90 characters, no quotation marks, no attribution"),
});
export type Caption = z.infer<typeof Caption>;

export async function captionPhoto(jpegBase64: string, style: "motivating" | "romantic" | "mixed", tone: string, avoid: string[]): Promise<Caption> {
  const styleText = style === "mixed" ? "motivating or romantic, whichever suits the photo" : style;
  const out = await parse(Caption, {
    system:
      "You write a single short caption shown beside a family photo on an e-ink frame. It must fit what is actually in the photo (people, a place, food...). Original words only: never quote or attribute anyone. No hashtags, no emoji, no quotation marks. Do not name or guess the identity of people.",
    content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: jpegBase64 } },
      {
        type: "text",
        text: `Style: ${styleText}. Tone: ${tone}. At most 90 characters.${
          avoid.length ? `\nDo not reuse or closely echo any of these earlier captions:\n${avoid.map((a) => `- ${a}`).join("\n")}` : ""
        }`,
      },
    ],
    maxTokens: 300,
  });
  return { subject: out.subject, caption: clip(out.caption.replace(/^["“”']+|["“”']+$/g, "").trim(), 90) };
}

// ---------------------------------------------------------------- news
const NewsDigest = z.object({
  extract: z.string().describe("40 to 45 words for the frame: the key facts in plain language"),
  summary: z.string().describe("120 to 180 words for the app: what happened, context, and what's next if the text says so"),
});
export type NewsDigest = z.infer<typeof NewsDigest>;

export async function digestStory(title: string, text: string): Promise<NewsDigest> {
  const out = await parse(NewsDigest, {
    system:
      "You summarize a news story for a home e-ink frame and its companion app. Use only facts stated in the provided text; if the text is thin, write less rather than adding anything. Neutral tone, no opinion, no clickbait, no emoji.",
    content: `Headline: ${title}\n\nArticle text:\n${text.slice(0, 12000)}`,
    maxTokens: 700,
  });
  return { extract: clipWords(out.extract, 48), summary: clipWords(out.summary, 190) };
}

// ---------------------------------------------------------------- helpers
/** Shorten to a natural break (last comma/semicolon before the limit), falling back to a word boundary. */
function fitLine(s: string, max: number): string {
  const t = s.trim().replace(/\s+/g, " ").replace(/[.]$/, "");
  if (t.length <= max) return t;
  const head = t.slice(0, max);
  const cut = Math.max(head.lastIndexOf(","), head.lastIndexOf(";"));
  if (cut >= 12) return head.slice(0, cut);
  return head.replace(/\s+\S*$/, "");
}
function clip(s: string, max: number): string {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, "") + "…";
}
function clipWords(s: string, max: number): string {
  const words = s.trim().split(/\s+/);
  return words.length <= max ? words.join(" ") : words.slice(0, max).join(" ") + "…";
}
