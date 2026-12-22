"use client";
// PROTOTYPE (#688) direction 4, Tabs: the title and one meta line, then Brief · Journey · Conversation (n), one view at
// a time. Brief holds Problem, Goal (with its result once Closed), PRD, Files and Iterations; Journey holds each reached
// step with what happened in it, the result and this person's step; Conversation holds the comments, oldest first, and
// the comment box at its foot. Every panel stays mounted, so the bar's jumps still find their buttons.
import { useEffect, useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/arc/tabs/tabs";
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

export function TabsColumn({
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
  const [tab, setTab] = useState("brief");
  const requested = journey.events.find((event) => event.kind === "requested");

  // The bar opens the Journey's forms and the PRD's control by pressing their buttons: show the panel they sit in.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("#journey [data-journey-action]")) setTab("journey");
      if (target.closest("#prd-button")) setTab("brief");
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return (
    <>
      <header className="proto688-title" data-detail-title="">
        {title}
        <p className="proto688-meta">
          <span>{stage.status === "measuring" && until ? until : stage.label}</span>
          {requested && (
            <span>
              Requested by {requested.actor} on <LocalTime iso={requested.at} day />
            </span>
          )}
          {views?.outcome.followUpOf && (
            <span>
              <FollowUpOf views={views} />
            </span>
          )}
        </p>
      </header>
      <Tabs value={tab} onValueChange={setTab} className="proto688-tabs">
        <TabsList aria-label="Request">
          <TabsTrigger value="brief">Brief</TabsTrigger>
          <TabsTrigger value="journey">Journey</TabsTrigger>
          <TabsTrigger value="conversation">
            Conversation{list.length > 0 && <span className="proto688-count">{list.length}</span>}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="brief" forceMount className="proto688-panel">
          {problem}
          <ProtoGoal request={request} views={views} fallback={goal} withResult={stage.status === "closed"} />
          {noImpact}
          {prd}
          {files}
          {design}
          {iterations}
        </TabsContent>
        <TabsContent value="journey" forceMount className="proto688-panel">
          <JourneyPanel journey={journey} stage={stage.status} />
          <FollowUps views={views} />
        </TabsContent>
        <TabsContent value="conversation" forceMount className="proto688-panel">
          {list.length > 0 && (
            <ol className="proto688-stream" aria-label="Comments">
              {list.map((comment) => (
                <CommentItem key={comment.id} comment={comment} names={names} />
              ))}
            </ol>
          )}
          <div id="conversation" className="proto688-composer">
            <span id="conversation-heading" tabIndex={-1} className="sr-only">
              Comment
            </span>
            {commentForm}
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}

/** Each reached step with what happened in it; the Closed step carries the result. Unreached steps aren't drawn. */
function JourneyPanel({ journey, stage }: { journey: ReturnType<typeof useProtoJourney>; stage: string }) {
  const { views, steps, events } = journey;
  const result = resultLine(views);
  const closure = views?.outcome.closure;
  const inStep: Record<string, string[]> = {
    open: ["requested"],
    in_progress: ["picked"],
    done: ["done"],
    measuring: ["release"],
    closed: ["closed"],
  };
  return (
    <>
      <ol className="proto688-steps">
        {steps
          .filter((step) => step.state === "finished" || step.state === "current")
          .map((step) => (
            <li key={step.status} data-state={step.state}>
              <h3 className="proto688-subheading">{step.label}</h3>
              <ol className="proto688-stream">
                {events
                  .filter((event) => inStep[step.status]?.includes(event.kind))
                  .map((event) => (
                    <StoryRow key={event.id} event={event} />
                  ))}
              </ol>
              {step.status === "open" && stage === "open" && <div className="proto688-reviews">{journey.reviews}</div>}
              {step.status === "closed" && result && <p className="proto688-result">{result}</p>}
              {step.status === "closed" && closure?.learned && <Learned text={closure.learned} />}
            </li>
          ))}
      </ol>
      <CurrentStep journey={journey} />
    </>
  );
}
