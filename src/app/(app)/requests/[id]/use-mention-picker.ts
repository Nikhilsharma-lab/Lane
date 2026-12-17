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
import { loadMentionPeople } from "./mention-actions";

/**
 * #623: the comment box's @ picker. The people who can see the Request load once, when the box is first focused, so
 * the list is there by the time @ is typed; a failed load tries again on the next @. The people picked in this box
 * come first when the comment is posted, so of two people with the same name the one picked is mentioned.
 */
export function useMentionPicker(requestId: string, context: { orgId: string }) {
  const listId = `${useId().replace(/[^a-zA-Z0-9_-]/g, "")}-people`;
  const [people, setPeople] = useState<MentionPerson[] | null>(null);
  const [query, setQuery] = useState<MentionQuery | null>(null);
  const [active, setActive] = useState(0);
  const loading = useRef<Promise<MentionPerson[]> | null>(null);
  const picked = useRef<MentionPerson[]>([]);

  function load(): Promise<MentionPerson[]> {
    if (people) return Promise.resolve(people);
    loading.current ??= callAction(() => loadMentionPeople(requestId, context)).then(
      (result) => {
        if ("people" in result) {
          setPeople(result.people);
          return result.people;
        }
        loading.current = null;
        return [];
      },
      () => {
        loading.current = null;
        return [];
      },
    );
    return loading.current;
  }

  const options = query && people ? mentionOptions(people, query) : [];
  return {
    listId,
    optionId: (index: number) => `${listId}-${index}`,
    options,
    open: options.length > 0,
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
