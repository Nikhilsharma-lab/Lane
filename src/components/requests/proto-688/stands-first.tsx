"use client";
// PROTOTYPE (#688) direction 3, Where it stands first: under the title, one block that says where the Request stands
// and changes by stage (who has it, measuring until when, or the result and what was learned), with this person's step
// in it. Then the brief, then the Conversation with its comment box at the head and the newest comment first. The
// story (Journey and Activity as one list) sits folded at the foot as History.
import { LocalTime } from "../local-time";
import type { ColumnParts } from "./column";
import { useProtoJourney } from "./journey";
import {
  CommentItem,
  CurrentStep,
  FollowUpOf,
  FollowUps,
  Learned,
  ProtoGoal,
  StoryRow,
  measuringUntil,
  resultLine,
  useShownComments,
  useStage,
} from "./parts";

export function StandsFirst({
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
  const stage = useStage();
  const { list, names } = useShownComments(comments);
  const { views } = journey;
  const until = measuringUntil(views);
  const last = journey.events.at(-1);
  const closure = views?.outcome.closure;
  const result = resultLine(views);

  const headline =
    stage.status === "closed"
      ? (result ?? stage.label)
      : stage.status === "measuring"
        ? until
          ? until
          : "Measuring"
        : stage.status === "in_progress"
          ? request.assigneeName
            ? `${request.assigneeName} is on it`
            : "In progress"
          : stage.status === "done"
            ? "Done, waiting for the release"
            : "Open";
  return (
    <>
      <header className="proto688-title" data-detail-title="">
        {title}
      </header>
      <section aria-label="Where it stands" className="proto688-stands" data-stage={stage.status}>
        <p className="proto688-stands-headline">{headline}</p>
        {last && (
          <p className="proto688-stands-since">
            {last.actor ? `${last.actor} ` : ""}
            {last.text} on <LocalTime iso={last.at} day />
            {views?.outcome.followUpOf && (
              <>
                {" · "}
                <FollowUpOf views={views} />
              </>
            )}
          </p>
        )}
        {closure?.learned && <Learned text={closure.learned} />}
        {stage.status === "open" && <div className="proto688-reviews">{journey.reviews}</div>}
        <CurrentStep journey={journey} />
      </section>
      {problem}
      <ProtoGoal request={request} views={views} fallback={goal} />
      {noImpact}
      {prd}
      {files}
      {design}
      {iterations}
      <FollowUps views={views} />
      <section id="proto688-conversation" aria-labelledby="proto688-conversation-heading" className="proto688-section">
        <h2 id="proto688-conversation-heading" className="proto688-heading">
          Conversation{list.length > 0 && <span className="proto688-count">{list.length}</span>}
        </h2>
        <div id="conversation" className="proto688-composer">
          <span id="conversation-heading" tabIndex={-1} className="sr-only">
            Comment
          </span>
          {commentForm}
        </div>
        {list.length > 0 && (
          <ol className="proto688-stream" aria-label="Comments, newest first">
            {[...list].reverse().map((comment) => (
              <CommentItem key={comment.id} comment={comment} names={names} />
            ))}
          </ol>
        )}
      </section>
      {journey.events.length > 0 && (
        <details className="proto688-history proto688-section">
          <summary>
            <span className="proto688-heading">History</span>
            <span className="proto688-count">{journey.events.length}</span>
          </summary>
          <ol className="proto688-stream" aria-label="What happened">
            {journey.events.map((event) => (
              <StoryRow key={event.id} event={event} />
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
