"use client";

import { useId, useRef, useState } from "react";
import { callAction } from "@/lib/action-call";
import {
  insertMention,
  mentionOptions,
  readMentionQuery,
  type MentionPerson,
  type MentionQuery,
} from "@/lib/comment-mentions";
import { mentionPeopleLoader, type MentionPeople } from "@/lib/mention-people";
import { loadMentionPeople } from "./mention-actions";

/**
 * #623: the comment box's @ picker. The people who can see the Request load once, when the box is first focused, so
 * the list is there by the time @ is typed. Until they arrive an open picker says they're loading, and a failed load
 * tries again by itself (src/lib/mention-people.ts); once those tries are spent it says so, with Try again, and typing
 * again starts over too. The people picked in this box come first when the comment is posted, so of two people with the
 * same name the one picked is mentioned.
 */
export function useMentionPicker(requestId: string, context: { orgId: string }) {
  const listId = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-people`;
  const [people, setPeople] = useState<MentionPeople>({ kind: "idle" });
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [active, setActive] = useState(0);
  const loader = useRef<ReturnType<typeof mentionPeopleLoader> | null>(null);
  const picked = useRef<MentionPerson[]>([]);

  function load(): Promise<MentionPerson[]> {
    loader.current ??= mentionPeopleLoader({
      fetchPeople: () => callAction(() => loadMentionPeople(requestId, context)),
      onChange: setPeople,
    });
    return loader.current.load();
  }

  const options = query && people.kind === "loaded" ? mentionOptions(people.people, query) : [];
  return {
    listId,
    optionId: (index: number) => `${listId}-${index}`,
    options,
    open: options.length > 0,
    /** What an open picker says instead of names: that people are loading, or that they couldn't be loaded. */
    notice: query && (people.kind === "loading" || people.kind === "failed") ? people : null,
    active: Math.min(active, Math.max(options.length - 1, 0)),
    setActive,
    load() {
      void load();
    },
    close() {
      setQuery(null);
    },
    /** Reads the text before the caret after each change or caret move. */
    read(text: string, caret: number | null) {
      const next = readMentionQuery(text, caret ?? text.length);
      if (next?.start !== query?.start || next?.term !== query?.term) setActive(0);
      setQuery(next);
      if (next) void load();
    },
    /** The box after picking `person`, or null when the picker isn't open. */
    choose(text: string, caret: number, person: MentionPerson) {
      if (!query) return null;
      picked.current = [person, ...picked.current.filter((other) => other.id !== person.id)];
      setQuery(null);
      return insertMention(text, caret, query, person);
    },
    /** Who a comment's "@Name"s may mean: the people picked here first, then everyone who can see the Request. */
    async peopleFor(text: string): Promise<MentionPerson[]> {
      if (!text.includes("@")) return [];
      return [...picked.current, ...(await load())];
    },
  };
}
