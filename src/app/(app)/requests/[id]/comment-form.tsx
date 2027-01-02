"use client";

import { callAction } from "@/lib/action-call";
import { thrownMessage } from "@/lib/failure-messages";
import { useEffect, useId, useLayoutEffect, useRef, useState, type TextareaHTMLAttributes } from "react";
import { Button } from "@/components/arc/button/button";
import { Alert } from "@/components/arc/alert/alert";
import { KeyCap } from "@/components/keyboard/key-caps";
import { usePlatform } from "@/components/arc/shortcut-recorder/shortcut-recorder";
import { CommentThreadAvatar } from "@/components/arc/comment-thread/comment-thread";
import threadStyles from "@/components/arc/comment-thread/comment-thread.module.css";
import { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { useOptionalDetailRequest } from "@/components/requests/detail-context";
import { useDetailSession } from "@/components/requests/list-view-state";
import { usePendingMutationWriter } from "@/components/requests/pending-mutations-provider";
import { encodeMentions, mentionPickerKey, type MentionPerson } from "@/lib/comment-mentions";
import { addComment } from "./actions";
import styles from "./comment-form.module.css";
import { useMentionPicker } from "./use-mention-picker";

type SubmissionState = "idle" | "posting" | "error" | "success";

/**
 * Plan item 2.5: a posted comment shows in the conversation in the same
 * frame, through the layout-level overlay, and the box clears so the person
 * can keep writing. The post stays locked until addComment answers. On a
 * refusal or a lost response the pending comment goes and its text comes
 * back into the box, ahead of anything typed meanwhile. The draft is kept
 * per Request in the layout's memory, so J, K, Esc or Back never lose it.
 * When the post fails after the form has gone (the person left with Esc, J
 * or K while it was in flight), the text goes back into that Request's draft
 * and a toast says so, so a failed post is never silent.
 */
export function CommentForm({
  requestId,
  context,
  author,
}: {
  requestId: string;
  context: { orgId: string };
  /** The name the pending comment shows; defaults to the Request detail's viewer. */
  author?: string;
}) {
  const fieldId = useId();
  const platform = usePlatform();
  const overlay = usePendingMutationWriter();
  const detail = useOptionalDetailRequest();
  const { commentDrafts } = useDetailSession();
  const { toast } = useToastStack();
  const authorName = author ?? detail?.viewer.name ?? "You";
  const requestName = detail?.name ?? "this Request";
  const [body, setBody] = useState(() => commentDrafts.get(requestId) ?? "");
  const [submissionState, setSubmissionState] = useState<SubmissionState>("idle");
  const [error, setError] = useState<string | null>(null);
  const submissionLock = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const pending = submissionState === "posting";
  const empty = body.trim().length === 0;
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const mentions = useMentionPicker(requestId, context);

  function keepDraft(value: string) {
    if (value) commentDrafts.set(requestId, value);
    else commentDrafts.delete(requestId);
  }

  // Where the caret goes once a picked name is in the box: set as the box renders, before the next key lands.
  const caretAfterPick = useRef<number | null>(null);
  useLayoutEffect(() => {
    const caret = caretAfterPick.current;
    if (caret === null) return;
    caretAfterPick.current = null;
    fieldRef.current?.focus();
    fieldRef.current?.setSelectionRange(caret, caret);
  }, [body]);

  function chooseMention(person: MentionPerson) {
    const next = mentions.choose(body, fieldRef.current?.selectionStart ?? body.length, person);
    if (!next) return;
    caretAfterPick.current = next.caret;
    setBody(next.text);
    keepDraft(next.text);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submissionLock.current || empty) return;

    submissionLock.current = true;
    setSubmissionState("posting");
    setError(null);

    const text = body;
    const formData = new FormData();
    // Shown at once; the server trims the same way.
    const key = overlay?.appendComment(requestId, { body: text.trim(), authorName });
    setBody("");
    keepDraft("");

    // The pending comment goes and the text returns, ahead of anything typed since.
    // The layout's draft is the source: it outlives this form.
    const fail = (message: string) => {
      if (key) overlay?.dropComment(requestId, key);
      const current = commentDrafts.get(requestId) ?? "";
      const restored = current.trim() ? `${text}\n\n${current}` : text;
      keepDraft(restored);
      if (!mounted.current) {
        toast({
          type: "error",
          title: "Couldn’t post your comment",
          description: `Your draft is back in the comment box on ${requestName}.`,
        });
        return;
      }
      setBody(restored);
      setError(message);
      setSubmissionState("error");
    };

    try {
      // #623: each "@Name" of someone who can see the Request posts as a mention of them.
      formData.set("body", encodeMentions(text, await mentions.peopleFor(text)));
      const result = await callAction(() => addComment(requestId, formData, context));

      if ("error" in result) {
        fail(result.error);
        return;
      }

      // addComment revalidated the detail path, so its response already
      // carries the new comment. A router refresh here would render twice.
      // The pending row keeps its place under the server id until then.
      if (key && result.comment) overlay?.confirmComment(requestId, key, result.comment);
      setSubmissionState("success");
    } catch (thrown) {
      fail(thrownMessage(thrown, "Couldn’t post your comment. Your draft is still here. Try again."));
    } finally {
      submissionLock.current = false;
    }
  }

  const fieldProps: TextareaHTMLAttributes<HTMLTextAreaElement> = {
    "aria-label": "Comment",
    "aria-invalid": Boolean(error) || undefined,
    "aria-describedby": error ? "comment-posting-shortcut comment-posting-error" : "comment-posting-shortcut",
    id: fieldId,
    autoComplete: "off",
    name: "body",
    placeholder: "Add a comment…",
    rows: 1,
    required: true,
    maxLength: 5000,
    value: body,
    // #623: the @ picker. The box is a combobox whose list shows while the caret follows an @.
    role: "combobox",
    "aria-autocomplete": "list",
    "aria-expanded": mentions.open,
    "aria-controls": mentions.listId,
    "aria-activedescendant": mentions.open ? mentions.optionId(mentions.active) : undefined,
    onFocus: mentions.load,
    onSelect(event) {
      mentions.read(event.currentTarget.value, event.currentTarget.selectionStart);
    },
    onChange(event) {
      setBody(event.target.value);
      keepDraft(event.target.value);
      mentions.read(event.target.value, event.target.selectionStart);
      if (submissionState === "error" || submissionState === "success") {
        setSubmissionState("idle");
        setError(null);
      }
    },
    onKeyDown(event) {
      // The open picker takes its keys first, so Enter picks a person and Escape closes only the list.
      const picked =
        event.nativeEvent.isComposing || event.metaKey || event.ctrlKey
          ? null
          : mentionPickerKey(event.key, mentions.active, mentions.options);
      // While the picker says people are loading or couldn't load, Escape closes only that.
      if (!picked && mentions.notice && event.key === "Escape" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.stopPropagation();
        mentions.close();
        return;
      }
      if (picked) {
        event.preventDefault();
        event.stopPropagation();
        if (picked.kind === "move") mentions.setActive(picked.active);
        else if (picked.kind === "choose") chooseMention(picked.person);
        else mentions.close();
        return;
      }
      if (
        event.key === "Enter" &&
        (event.metaKey || event.ctrlKey) &&
        !event.nativeEvent.isComposing &&
        !submissionLock.current &&
        !empty
      ) {
        event.preventDefault();
        formRef.current?.requestSubmit();
      }
      if (event.key === "Escape" && !event.nativeEvent.isComposing) {
        event.preventDefault();
        event.currentTarget.blur();
        // #721: back to the Activity heading, whose stream the box writes into.
        event.currentTarget
          .closest("[data-detail]")
          ?.querySelector<HTMLElement>("#activity-heading")
          ?.focus({ preventScroll: true });
      }
    },
  };

  return (
    <form ref={formRef} onSubmit={handleSubmit} className={styles.form} aria-busy={pending || undefined}>
      <div className={threadStyles.composer}>
        <CommentThreadAvatar author={{ id: detail?.viewer.id ?? requestId, name: authorName }} />
        {/* The picker closes when focus leaves the box, but not for its own Try again. */}
        <div
          className={threadStyles.fieldWrap}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) mentions.close();
          }}
        >
          <label htmlFor={fieldId} className="sr-only">
            Comment
          </label>
          <textarea
            {...fieldProps}
            ref={fieldRef}
            data-1p-ignore=""
            data-lpignore="true"
            className={threadStyles.field}
          />
          {mentions.open && (
            <ul id={mentions.listId} role="listbox" aria-label="People" className={threadStyles.suggestions}>
              {mentions.options.map((person, index) => (
                <li
                  key={person.id}
                  id={mentions.optionId(index)}
                  role="option"
                  aria-selected={index === mentions.active}
                  className={threadStyles.suggestion}
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerMove={() => mentions.setActive(index)}
                  onClick={() => chooseMention(person)}
                >
                  <CommentThreadAvatar author={person} size={20} />
                  {person.name}
                </li>
              ))}
            </ul>
          )}
          {mentions.notice && (
            <div className={threadStyles.suggestions}>
              {mentions.notice.kind === "loading" ? (
                <p role="status" className={styles.pickerNote}>
                  Loading people…
                </p>
              ) : (
                <div className={styles.pickerNote}>
                  <p role="alert">{mentions.notice.message}</p>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => {
                      fieldRef.current?.focus();
                      mentions.load();
                    }}
                  >
                    Try again
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
        <div className={threadStyles.composerActions}>
          <Button type="submit" size="sm" className={styles.post} loading={pending} disabled={empty && !pending}>
            {submissionState === "error" ? "Try again" : "Post comment"}
          </Button>
        </div>
      </div>
      {error && (
        <div id="comment-posting-error">
          <Alert tone="danger" title="Action failed">
            {error}
          </Alert>
        </div>
      )}
      <p id="comment-posting-status" className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {pending ? "Posting comment." : submissionState === "success" ? "Comment posted." : ""}
      </p>
      <span id="comment-posting-shortcut" className="sr-only">
        Press Command or Control plus Enter to post.
      </span>
      <span aria-hidden="true" className={styles.shortcut}>
        <KeyCap>{platform === "mac" ? "⌘" : "Ctrl"}</KeyCap>
        <KeyCap>↵</KeyCap> to post
      </span>
    </form>
  );
}
