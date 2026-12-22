import { describe, expect, it, vi } from "vitest";
import { OFFLINE_ANSWER } from "./failure-messages";
import { mentionPeopleLoader, PEOPLE_LOAD_FAILED, type MentionPeople } from "./mention-people";
import { OfflineError } from "./offline-error";

// #623: the @ picker's people. A person who types @ sees them load, and a failed load tries again by itself instead of
// leaving an empty picker until the next @.
const PEOPLE = [
  { id: "u_ada", name: "Ada Admin" },
  { id: "u_mina", name: "Mina Member" },
];
const FAILED = { error: PEOPLE_LOAD_FAILED };
const SESSION_ENDED = "Your session ended. Sign in again to continue.";

function loader(answers: (() => Promise<unknown>)[]) {
  const states: MentionPeople["kind"][] = [];
  const fetchPeople = vi.fn(() => (answers.shift() ?? (() => Promise.resolve({ people: PEOPLE })))());
  const waits: number[] = [];
  const people = mentionPeopleLoader({
    fetchPeople: fetchPeople as never,
    onChange: (state) => states.push(state.kind),
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  return { people, fetchPeople, states, waits };
}

describe("the @ picker's people", () => {
  it("say they're loading until they arrive, then load only once", async () => {
    let arrive!: (value: unknown) => void;
    const { people, fetchPeople, states } = loader([() => new Promise((resolve) => (arrive = resolve))]);
    const first = people.load();
    // The box was focused, then @ typed while the people were on their way: one call, and the picker says loading.
    const second = people.load();
    await Promise.resolve();
    expect(people.state()).toEqual({ kind: "loading" });
    arrive({ people: PEOPLE });
    expect(await first).toEqual(PEOPLE);
    expect(await second).toEqual(PEOPLE);
    expect(await people.load()).toEqual(PEOPLE);
    expect(fetchPeople).toHaveBeenCalledTimes(1);
    expect(states).toEqual(["loading", "loaded"]);
  });

  it("try again by themselves after a failed load, a refusal or a lost answer, with no second @", async () => {
    const { people, fetchPeople, states, waits } = loader([
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => Promise.resolve(FAILED),
    ]);
    expect(await people.load()).toEqual(PEOPLE);
    expect(fetchPeople).toHaveBeenCalledTimes(3);
    expect(waits).toEqual([500, 2000]);
    // Loading the whole time: never a moment that reads as "nobody".
    expect(states).toEqual(["loading", "loaded"]);
  });

  it("say they couldn't load only once the tries are spent, and start over when asked again", async () => {
    const { people, fetchPeople, states } = loader([
      () => Promise.resolve(FAILED),
      () => Promise.reject(new TypeError("Failed to fetch")),
      () => Promise.resolve(FAILED),
    ]);
    expect(await people.load()).toEqual([]);
    expect(people.state()).toEqual({ kind: "failed", message: PEOPLE_LOAD_FAILED });
    expect(fetchPeople).toHaveBeenCalledTimes(3);
    expect(await people.load()).toEqual(PEOPLE);
    expect(states).toEqual(["loading", "failed", "loading", "loaded"]);
  });

  it("aren't tried again when the session ended or the browser is offline, which would answer the same", async () => {
    const ended = loader([() => Promise.resolve({ error: SESSION_ENDED, sessionExpired: true })]);
    expect(await ended.people.load()).toEqual([]);
    expect(ended.people.state()).toEqual({ kind: "failed", message: SESSION_ENDED });
    expect(ended.fetchPeople).toHaveBeenCalledTimes(1);

    const offline = loader([() => Promise.reject(new OfflineError())]);
    expect(await offline.people.load()).toEqual([]);
    expect(offline.people.state()).toEqual({ kind: "failed", message: OFFLINE_ANSWER });
    expect(offline.fetchPeople).toHaveBeenCalledTimes(1);
  });
});
