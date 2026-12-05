import "server-only";
import { Redis } from "@upstash/redis";

let redis: Redis | undefined;

// The one Upstash KV client the AI rate limit and the Inbox email pause share,
// made on first use. Undefined, with one log line naming who is affected, while
// the KV env is missing. Construction can throw on malformed configuration, so
// callers keep it inside their own try.
export function upstashRedis(log: { tag: string; consequence: string }): Redis | undefined {
  if (!redis) {
    const url = process.env.KV_REST_API_URL?.trim();
    const token = process.env.KV_REST_API_TOKEN?.trim();
    if (!url || !token) {
      console.error(`[${log.tag}] KV_REST_API_URL / KV_REST_API_TOKEN missing — ${log.consequence}`);
      return undefined;
    }
    redis = new Redis({ url, token });
  }
  return redis;
}

const MESSAGE_LIMIT = 120;

// A failed KV call, described for a log line: the error's class, its HTTP status when it has one, and a short
// message. Never the token, the URL or a header: the KV env values, anything shaped like a URL and auth headers are
// replaced, and an Upstash command's arguments (", command was: …", which hold user ids) are cut off. Something
// thrown that isn't an Error is named only by its kind, since its text could be anything.
export function describeKvError(error: unknown): string {
  if (!(error instanceof Error)) return `a ${typeof error}, not an Error`;
  const name = error.name && error.name !== "Error" ? error.name : error.constructor.name || "Error";
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const code = status ?? statusCode;
  const head = typeof code === "number" ? `${name}, HTTP ${code}` : name;
  const message = redact(error.message);
  return message ? `${head}: ${message}` : head;
}

function redact(message: string): string {
  let text = message.split(", command was:")[0];
  const envValues: [string | undefined, string][] = [
    [process.env.KV_REST_API_URL?.trim(), "<url>"],
    [process.env.KV_REST_API_TOKEN?.trim(), "<token>"],
  ];
  for (const [value, mark] of envValues) {
    if (value && value.length >= 8) text = text.replaceAll(value, mark);
  }
  text = text
    .replace(/[a-z][a-z0-9+.-]*:\/\/\S*/gi, "<url>")
    .replace(/\b(?:proxy-)?authorization\s*[:=]\s*(?:bearer\s+)?\S+/gi, "<header>")
    .replace(/\bbearer\s+\S+/gi, "<header>")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > MESSAGE_LIMIT ? `${text.slice(0, MESSAGE_LIMIT - 1)}…` : text;
}
