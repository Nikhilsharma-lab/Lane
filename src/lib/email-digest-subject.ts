/**
 * An email digest's subject (Nikhil, 2026-12-15). A fixed string (CODING_STANDARDS.md, "Subjects and From names are
 * fixed strings"): Lane's own words for the kinds of item and their counts, never who acted, a Request's title or the
 * workspace's name. One item says what it is; otherwise up to two kinds are named, in `KINDS`' order, and the rest
 * are counted as "and N more". Pure.
 */
import type { DigestItem } from "./email-digest";
import type { ForYourInformationKind, NeedsYouKind } from "./inbox-read-model";

/** The kinds a digest can hold: the Needs-you kinds and the For-your-information kinds that may leave Lane. */
export type DigestKind = NeedsYouKind | Exclude<ForYourInformationKind, "invite_accepted">;

type KindWords = {
  kind: DigestKind;
  /** The subject for this one item, before " in Lane". */
  one: string;
  /** How several of this kind are counted. */
  count: (n: number) => string;
};

const counted = (one: string, many: string) => (n: number) => `${n} ${n === 1 ? one : many}`;

/**
 * Each kind's words, in the fixed order a subject names kinds in: what needs you (a Concern on your Request, a review
 * asked of you, then Lane's own Result due and Record the release), then what came to you directly (a mention, a
 * handover, a Guest submission waiting, your submission taken on), then answers to a review you asked for, then
 * activity on Requests you're subscribed to, the latest step first.
 */
const KINDS: readonly KindWords[] = [
  {
    kind: "concern",
    one: "A Concern was raised on your Request",
    count: counted("Concern needs you", "Concerns need you"),
  },
  { kind: "review", one: "A review is waiting for you", count: counted("review needs you", "reviews need you") },
  { kind: "result_due", one: "A result is due", count: counted("result due", "results due") },
  {
    kind: "record_release",
    one: "A release is waiting to be recorded",
    count: counted("release to record", "releases to record"),
  },
  { kind: "mentioned", one: "You were mentioned", count: counted("mention", "mentions") },
  {
    kind: "handed_over",
    one: "A Request was handed to you",
    count: counted("Request handed to you", "Requests handed to you"),
  },
  {
    kind: "guest_submitted",
    one: "A Guest submitted a Request",
    count: counted("Guest submission", "Guest submissions"),
  },
  { kind: "taken_on", one: "Your Request was taken on", count: counted("Request taken on", "Requests taken on") },
  { kind: "review_concern", one: "A Reviewer raised a Concern", count: counted("Concern raised", "Concerns raised") },
  {
    kind: "review_looks_good",
    one: "A Reviewer said it looks good",
    count: counted("Looks good answer", "Looks good answers"),
  },
  { kind: "comment_added", one: "New comment on a Request", count: counted("comment", "comments") },
  { kind: "request_closed", one: "A Request was closed", count: counted("Request closed", "Requests closed") },
  { kind: "release_recorded", one: "A release was recorded", count: counted("release recorded", "releases recorded") },
  {
    kind: "request_done",
    one: "A Request was marked Done",
    count: counted("Request marked Done", "Requests marked Done"),
  },
  {
    kind: "request_picked_up",
    one: "A Request was picked up",
    count: counted("Request picked up", "Requests picked up"),
  },
];

const NEEDS_YOU: ReadonlySet<DigestKind> = new Set(["concern", "review", "result_due", "record_release"]);

/**
 * "A review is waiting for you in Lane", "2 reviews need you, and 3 comments in Lane", "1 mention and 4 comments in
 * Lane", "1 result due, 2 mentions and 4 more in Lane". After a Needs-you count, the next one follows ", and".
 */
export function digestSubject(items: readonly DigestItem[]): string {
  const present = KINDS.map((words) => ({ words, n: items.filter((item) => item.kind === words.kind).length })).filter(
    (entry) => entry.n > 0,
  );
  if (items.length === 1 && present.length === 1) return `${present[0].words.one} in Lane`;
  const [first, second] = present;
  if (!first) throw new Error("digestSubject: a digest always lists an item");
  const lead = first.words.count(first.n);
  if (!second) return `${lead} in Lane`;
  const next = second.words.count(second.n);
  const rest = items.length - first.n - second.n;
  if (!rest) return `${lead}${NEEDS_YOU.has(first.words.kind) ? ", and" : " and"} ${next} in Lane`;
  return `${lead}, ${next} and ${rest} more in Lane`;
}
