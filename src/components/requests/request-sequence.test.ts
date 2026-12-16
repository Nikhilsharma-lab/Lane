import { describe, expect, it } from "vitest";
import { advanceSequence, captureSequence, pageSequence, sequencePosition, settleSequence } from "./request-sequence";

// Plan item 2.5: Request detail's "2 / 5" and its previous and next targets.
describe("sequencePosition", () => {
  const ids = ["a", "b", "c", "d", "e"];

  it("places a Request in the middle with both neighbours", () => {
    expect(sequencePosition(captureSequence(ids, "b"), "b")).toEqual({
      index: 1,
      total: 5,
      previousId: "a",
      nextId: "c",
    });
  });

  it("has no previous at the first Request and no next at the last", () => {
    expect(sequencePosition(captureSequence(ids, "a"), "a")).toEqual({
      index: 0,
      total: 5,
      previousId: null,
      nextId: "b",
    });
    expect(sequencePosition(captureSequence(ids, "e"), "e")).toEqual({
      index: 4,
      total: 5,
      previousId: "d",
      nextId: null,
    });
  });

  it("is null without a sequence, for an id outside it, and for a Request the sequence was not opened at", () => {
    expect(sequencePosition(null, "a")).toBeNull();
    expect(sequencePosition(undefined, "a")).toBeNull();
    expect(sequencePosition(captureSequence(ids, "z"), "z")).toBeNull();
    // Reached from search or a notification after opening b from the list.
    expect(sequencePosition(captureSequence(ids, "b"), "c")).toBeNull();
  });

  it("follows the chain once J or K advances it", () => {
    const next = advanceSequence(captureSequence(ids, "b"), "c");
    expect(sequencePosition(next, "c")).toMatchObject({ index: 2, previousId: "b", nextId: "d" });
  });

  it("keeps the page being left in place until the next page arrives, then drops it", () => {
    const moving = advanceSequence(captureSequence(ids, "b"), "c", "b");
    expect(sequencePosition(moving, "b")).toMatchObject({ index: 1, previousId: "a", nextId: "c" });
    expect(sequencePosition(moving, "c")).toMatchObject({ index: 2, previousId: "b", nextId: "d" });
    // J pressed again before the page arrives repeats the same move.
    expect(advanceSequence(moving, "c", "b")).toEqual(moving);
    const arrived = settleSequence(moving);
    expect(sequencePosition(arrived, "b")).toBeNull();
    expect(sequencePosition(arrived, "c")).toMatchObject({ index: 2 });
    expect(settleSequence(arrived)).toBe(arrived);
    expect(settleSequence(null)).toBeNull();
  });
});

describe("captureSequence", () => {
  it("copies the list's order, so a later change to the list does not renumber it", () => {
    const source = ["a", "b", "c"];
    const sequence = captureSequence(source, "b");
    source.splice(0, 1);
    source.push("d");
    expect(sequence.ids).toEqual(["a", "b", "c"]);
    expect(sequencePosition(sequence, "b")).toMatchObject({ index: 1, total: 3 });
  });
});

// #635: a Request opened from a link or after a reload steps through the list's default order.
describe("pageSequence", () => {
  const listOrder = ["a", "b", "c", "d", "e"];
  const defaultOrder = ["e", "d", "c", "b", "a"];

  it("keeps the list's own sequence when the Request was opened from it", () => {
    const session = captureSequence(listOrder, "b");
    expect(pageSequence(session, defaultOrder, "b")).toBe(session);
  });

  it("steps a deep link or a reload through the default order", () => {
    expect(sequencePosition(pageSequence(null, defaultOrder, "d"), "d")).toEqual({
      index: 1,
      total: 5,
      previousId: "e",
      nextId: "c",
    });
    // A sequence left from another Request (opened from search after the list) gives way too.
    expect(sequencePosition(pageSequence(captureSequence(listOrder, "a"), defaultOrder, "d"), "d")).toMatchObject({
      index: 1,
      previousId: "e",
    });
  });

  it("has no previous at the first Request and no next at the last", () => {
    expect(sequencePosition(pageSequence(null, defaultOrder, "e"), "e")).toMatchObject({
      previousId: null,
      nextId: "d",
    });
    expect(sequencePosition(pageSequence(null, defaultOrder, "a"), "a")).toMatchObject({
      previousId: "b",
      nextId: null,
    });
  });

  it("has none while the default order is still on its way, or when it doesn't hold the Request", () => {
    expect(pageSequence(null, null, "d")).toBeNull();
    expect(pageSequence(null, defaultOrder, "z")).toBeNull();
  });
});
