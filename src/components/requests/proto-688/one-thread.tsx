"use client";
// PROTOTYPE (#688) direction 2, One thread (Arc Inbox triage's thread, Linear's issue): the title and one meta line,
// the brief (Problem, Goal with its result, PRD), then one oldest-first stream where the Journey's events sit as quiet
// rows among the comments, the current step at its end, and the comment box docked at the column's foot. No Journey
// outline, no Activity section.
import type { ColumnParts } from "./column";
import { useProto689 } from "../proto-689/variant";
import { useProtoJourney } from "./journey";
import {
  CommentItem,
  CurrentStep,
  FollowUpOf,
  FollowUps,
  ProtoGoal,
  StoryRow,
  measuringUntil,
  useShownComments,
  useStage,
} from "./parts";

export function OneThread({
  request,
  comments,
  title,
  problem,
  goal,
  noImpact,
  prd,
  iterations,
  files,
  design,
  commentForm,
}: ColumnParts) {
  const journey = useProtoJourney(request);
  // PROTO-689: the column lists follow-ups only in Baseline and Properties; Facts and Two subjects list them in the panel.
  const panelVariant = useProto689();
  const stage = useStage();
  const { list, names } = useShownComments(comments);
  const until = measuringUntil(journey.views);
  const stream = [
    ...journey.events.map((event) => ({ at: event.at, node: <StoryRow key={event.id} event={event} /> })),
    ...list.map((comment) => ({
      at: comment.at,
      node: <CommentItem key={comment.id} comment={comment} names={names} />,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const followUpOf = <FollowUpOf views={journey.views} />;
  return (
    <>
      <header className="proto688-title" data-detail-title="">
        {title}
        <p className="proto688-meta">
          <span>{stage.status === "measuring" && until ? until : stage.label}</span>
          {list.length > 0 && (
            <a href="#proto688-thread">{list.length === 1 ? "1 comment" : `${list.length} comments`}</a>
          )}
          {journey.views?.outcome.followUpOf && <span>{followUpOf}</span>}
        </p>
      </header>
      {problem}
      <ProtoGoal request={request} views={journey.views} fallback={goal} withResult />
      {noImpact}
      {prd}
      {stage.status === "open" && <div className="proto688-reviews">{journey.reviews}</div>}
      {files}
      {design}
      {iterations}
      {(panelVariant === 1 || panelVariant === 3) && <FollowUps views={journey.views} />}
      <section id="proto688-thread" aria-labelledby="proto688-thread-heading" className="proto688-section">
        <h2 id="proto688-thread-heading" className="proto688-heading">
          Activity
        </h2>
        <ol className="proto688-stream" aria-label="What happened and what was said">
          {stream.map((item) => item.node)}
        </ol>
        <CurrentStep journey={journey} />
        <div id="conversation" className="proto688-composer" data-docked="">
          <span id="conversation-heading" tabIndex={-1} className="sr-only">
            Comment
          </span>
          {commentForm}
        </div>
      </section>
    </>
  );
}
