/**
 * #623 (spec #620, decided in #611): mentions in comments. A comment's body stays text, and a mention is a token in it
 * that carries the person's id, so the comment always shows their current name. Pure and client-safe: the comment box,
 * the conversation and the server all read tokens through this module. Who may be mentioned is the server's call
 * (request-subscriptions.ts): nothing here trusts a name or an id.
 */

/** Someone the @ picker offers. */
export type MentionPerson = { id: string; name: string };

/** A mention as stored in a comment body. */
export const mentionToken = (userId: string) => `<@${userId}>`;

/** One token, for JavaScript and for Postgres. Ids are Better Auth's (letters and digits) or earlier ones with `_` and `-`. */
export const MENTION_TOKEN_PATTERN = "<@([A-Za-z0-9_-]{1,100})>";
const TOKEN = new RegExp(MENTION_TOKEN_PATTERN, "g");

/** The ids a body's tokens carry, each once, in the order they first appear. */
export function mentionedIds(body: string): string[] {
  return [...new Set(Array.from(body.matchAll(TOKEN), (match) => match[1]))];
}

export type MentionSegment = { kind: "text"; text: string } | { kind: "mention"; id: string; name: string };

/** What a mention of someone who can't be named reads as: they left, or can't see the Request. */
export const UNNAMED_MENTION = "@someone";

/**
 * A body as text and mentions. A token without a name in `names` (someone who left or can't see the Request) reads as
 * the text "@someone", so a raw token never shows.
 */
export function mentionSegments(body: string, names: Readonly<Record<string, string>> = {}): MentionSegment[] {
  const segments: MentionSegment[] = [];
  let text = "";
  let from = 0;
  for (const match of body.matchAll(TOKEN)) {
    const name = Object.hasOwn(names, match[1]) ? names[match[1]] : undefined;
    text += body.slice(from, match.index);
    from = match.index + match[0].length;
    if (!name) {
      text += UNNAMED_MENTION;
      continue;
    }
    if (text) segments.push({ kind: "text", text });
    segments.push({ kind: "mention", id: match[1], name });
    text = "";
  }
  text += body.slice(from);
  if (text) segments.push({ kind: "text", text });
  return segments;
}

/** A body as plain text, each mention as "@Name" (or "@someone"), for a message outside Lane. */
export const mentionText = (body: string, names: Readonly<Record<string, string>>) =>
  mentionSegments(body, names)
    .map((segment) => (segment.kind === "mention" ? `@${segment.name}` : segment.text))
    .join("");

/** The @ the caret is typing after, and what follows it so far. */
export type MentionQuery = { start: number; term: string };

/** The picker is open while the caret follows an @ that starts a word, so an email address never opens it. */
export function readMentionQuery(text: string, caret: number): MentionQuery | null {
  const match = /(^|\s)@([\p{L}\p{N}'’-]*)$/u.exec(text.slice(0, caret));
  return match ? { start: caret - match[2].length - 1, term: match[2] } : null;
}

/** How many people the picker shows at once; typing narrows it. */
export const MENTION_OPTIONS_SHOWN = 5;

/** The people whose name, or any word of it, starts with what was typed. */
export function mentionOptions(people: readonly MentionPerson[], query: MentionQuery): MentionPerson[] {
  const term = query.term.toLocaleLowerCase();
  return people
    .filter((person) => {
      const name = person.name.toLocaleLowerCase();
      return name.startsWith(term) || name.split(/\s+/).some((part) => part.startsWith(term));
    })
    .slice(0, MENTION_OPTIONS_SHOWN);
}

export type MentionPickerKey =
  | { kind: "move"; active: number }
  | { kind: "choose"; person: MentionPerson }
  | { kind: "close" };

/** What a key does while the picker shows `options`; null when the key is the comment box's own. */
export function mentionPickerKey(
  key: string,
  active: number,
  options: readonly MentionPerson[],
): MentionPickerKey | null {
  if (!options.length) return null;
  if (key === "ArrowDown" || key === "ArrowUp")
    return { kind: "move", active: (active + (key === "ArrowDown" ? 1 : -1) + options.length) % options.length };
  if (key === "Enter" || key === "Tab") return { kind: "choose", person: options[active] ?? options[0] };
  if (key === "Escape") return { kind: "close" };
  return null;
}

/** The box after picking `person`: "@Name" in place of what was typed, then a space unless punctuation follows. */
export function insertMention(
  text: string,
  caret: number,
  query: MentionQuery,
  person: MentionPerson,
): { text: string; caret: number } {
  const after = text.slice(caret);
  const name = `@${person.name}${/^[\s,.;:!?)]/.test(after) ? "" : " "}`;
  return { text: `${text.slice(0, query.start)}${name}${after}`, caret: query.start + name.length };
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The body to post: each "@Name" of someone in `people` becomes a mention of them. The first person with a name wins,
 * so put the people picked in this box first; a longer name wins over one it starts with.
 */
export function encodeMentions(text: string, people: readonly MentionPerson[]): string {
  const byName = new Map<string, string>();
  for (const person of people) if (person.name && !byName.has(person.name)) byName.set(person.name, person.id);
  if (!byName.size) return text;
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(escaped);
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}@])@(${names.join("|")})(?![\\p{L}\\p{N}])`, "gu");
  return text.replace(pattern, (_match, name: string) => mentionToken(byName.get(name)!));
}
