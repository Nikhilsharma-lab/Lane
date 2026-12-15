"use client";

import { useMemo, type ReactNode } from "react";
import { CommentThread } from "@/components/arc/comment-thread/comment-thread";
import threadStyles from "@/components/arc/comment-thread/comment-thread.module.css";
import { LinkedText } from "@/components/linked-text";
import { mentionSegments } from "@/lib/comment-mentions";
import { LocalTime } from "./local-time";
import { useDetailRequest } from "./detail-context";
import type { RequestComment } from "./detail-view";
import { usePendingComments } from "./pending-mutations-provider";
import styles from "./detail.module.css";
import { SectionHeading } from "./section-heading";
import { SubscribeButton } from "./subscribe-button";

/** A server comment; its time is phrased in the browser by LocalTime, so hydration never disagrees about "3h ago". */
export type ConversationComment = RequestComment;

/**
 * Plan item 2.5: the server's comments, then the viewer's pending ones from
 * the layout-level overlay. A posted comment shows in the same frame with
 * "Sending…", keeps its place under its server id once addComment confirms
 * it, and is replaced by the server's copy (same id, so no remount) when the
 * revalidated render lists it. A failure removes it and the form restores
 * the text.
 */
/**
 * #281 (B21): web addresses in a comment open in a new tab. Comments never fold. #623: each mention reads as the
 * person's current name, set apart from the text; a token for anyone who can't see the Request stays text.
 */
function CommentText({ text, names }: { text: string; names: Readonly<Record<string, string>> }) {
  return mentionSegments(text, names).map((segment, index) =>
    segment.kind === "mention" ? (
      <span key={index} className={threadStyles.mention}>
        @{segment.name}
      </span>
    ) : (
      <LinkedText key={index} text={segment.text} />
    ),
  );
}

/** Only mention tokens are set apart: an "@" typed before a name, without picking the person, stays text. */
const NO_NAME_MATCHING: never[] = [];

export function DetailConversation({ comments, children }: { comments: ConversationComment[]; children: ReactNode }) {
  const { request, viewer } = useDetailRequest();
  const shown = usePendingComments(request.id, comments);
  // Every comment's names come from the same Request, so one map serves the conversation.
  const renderText = useMemo(() => {
    const names = Object.assign({}, ...comments.map((comment) => comment.mentions ?? {})) as Record<string, string>;
    return (text: string) => <CommentText text={text} names={names} />;
  }, [comments]);
  const threadComments = useMemo(
    () =>
      shown.map((comment) => ({
        id: comment.id,
        author: { id: comment.id, name: comment.authorName ?? "Unknown member" },
        body: comment.body,
        createdAt: "pending" in comment && comment.pending === "sending" ? "Sending…" : comment.createdAt.toISOString(),
      })),
    [shown],
  );
  return (
    <section id="conversation" aria-labelledby="conversation-heading" className={styles.section}>
      <div className={styles.conversationHeader}>
        <SectionHeading level={2} id="conversation-heading" tabIndex={-1} className={styles.sectionHeading}>
          Conversation
        </SectionHeading>
        <SubscribeButton />
      </div>
      <CommentThread
        comments={threadComments}
        currentUser={viewer}
        readOnly
        composer={children ?? null}
        renderTimestamp={(comment) =>
          comment.createdAt === "Sending…" ? comment.createdAt : <LocalTime iso={comment.createdAt} />
        }
        renderText={renderText}
        people={NO_NAME_MATCHING}
        labels={{ thread: "Request comments", empty: "No comments yet." }}
      />
    </section>
  );
}
