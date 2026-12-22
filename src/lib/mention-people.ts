/**
 * #623: the people the comment box's @ picker offers, loaded once per box. While they load the picker says so, and a
 * failed load tries again on its own a couple of times, so a person who types @ is never shown "nobody" for a list
 * that simply hasn't arrived. Only when those tries fail too does the picker say it couldn't load people, with Try
 * again; typing again also starts over. An ended session or an offline browser isn't tried again: it would only
 * answer the same. Framework-free, so the retry rules are checked without a browser (mention-people.test.ts).
 */
import { isExpiredActionResult } from "./action-session-failure";
import type { MentionPerson } from "./comment-mentions";
import { isOfflineError, thrownMessage } from "./failure-messages";

export const PEOPLE_LOAD_FAILED = "Couldn’t load people. Try again.";

export type MentionPeople =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "loaded"; people: MentionPerson[] }
  | { kind: "failed"; message: string };

type Answer = { people: MentionPerson[] } | { error: string; sessionExpired?: true };

/** How long to wait before each automatic try after the first. */
export const PEOPLE_RETRY_DELAYS_MS = [500, 2000] as const;

export function mentionPeopleLoader({
  fetchPeople,
  onChange,
  retryDelays = PEOPLE_RETRY_DELAYS_MS,
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
  fetchPeople: () => Promise<Answer>;
  onChange: (state: MentionPeople) => void;
  retryDelays?: readonly number[];
  wait?: (ms: number) => Promise<void>;
}) {
  let state: MentionPeople = { kind: "idle" };
  let running: Promise<MentionPerson[]> | null = null;
  const set = (next: MentionPeople) => {
    state = next;
    onChange(next);
  };

  async function run(): Promise<MentionPerson[]> {
    set({ kind: "loading" });
    for (let attempt = 0; ; attempt += 1) {
      let failure: { message: string; final: boolean };
      try {
        const answer = await fetchPeople();
        if ("people" in answer) {
          set({ kind: "loaded", people: answer.people });
          return answer.people;
        }
        failure = { message: answer.error || PEOPLE_LOAD_FAILED, final: isExpiredActionResult(answer) };
      } catch (thrown) {
        failure = { message: thrownMessage(thrown, PEOPLE_LOAD_FAILED), final: isOfflineError(thrown) };
      }
      const delay = retryDelays[attempt];
      if (failure.final || delay === undefined) {
        set({ kind: "failed", message: failure.message });
        return [];
      }
      await wait(delay);
    }
  }

  return {
    state: () => state,
    /** The people, loading them unless they're here or on their way; after a failure, it starts over. [] on failure. */
    load(): Promise<MentionPerson[]> {
      if (state.kind === "loaded") return Promise.resolve(state.people);
      running ??= run().finally(() => {
        running = null;
      });
      return running;
    },
  };
}
