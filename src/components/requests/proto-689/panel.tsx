"use client";
// PROTOTYPE (#689), throwaway: three directions for the side panel's properties and lists, mounted in place in
// DetailSidePanel (the docked panel and its popup draw the same content). In place, not on a /proto route: the panel's
// moves, priority rules and role hang on the live Request and the reader, which a fake route would only imitate.
// Never merge, never deploy. NOT THE FINAL UI: the chosen direction is rebuilt from Arc's components in the spec.
//
// Shared by all three: no Submitted row (PD3, the card says when, and who filed it when that's someone else), no due
// tag (PD8, #688 put the Measuring countdown in the column's meta line and nowhere else), one list of properties
// (PD7), an empty value in words, never a chip (PD6), Other Requests without this Request's follow-ups or parent (P1)
// and a line when there are none (PD9).
import "./proto.css";
import type { ComponentProps, ReactNode } from "react";
import Link from "@/components/link";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { DropdownMenu } from "@/components/arc/dropdown-menu/dropdown-menu";
import { Select } from "@/components/arc/select/select";
import { ProjectMarker } from "@/components/projects/project-marker";
import type { RequestRef, RequestSidePanelData } from "@/lib/data/request-side-panel";
import { formatRequestCode } from "@/lib/request-code";
import { REQUEST_PRIORITY_LABELS } from "@/lib/request-constants";
import { JOURNEY_STATUSES } from "@/lib/request-journey";
import { availableMove, canEditRequest } from "@/lib/request-lifecycle";
import { useDetailRequest } from "../detail-context";
import { useDetailJourney, useDetailMoves } from "../detail-properties";
import { LocalTime } from "../local-time";
import { priorityOptions } from "../priority-options";
import { LabelDot, useRequestLabels } from "../request-labels";
import { PriorityGlyph } from "../row-presentation";
import { StatusGlyph } from "../status-glyph";
import { useProto689 } from "./variant";

const OTHERS_SHOWN = 5;
const statusLabel = (ref: RequestRef) => JOURNEY_STATUSES.find((step) => step.status === ref.status)!.label;
const firstName = (name: string) => name.split(" ")[0];

/** The live Request's properties, each as a value, whether it's a control, and what an empty one says. */
function useFacts() {
  const { request, viewer } = useDetailRequest();
  const { journey } = useDetailJourney();
  const { move: runMove, setPriority } = useDetailMoves();
  const move = availableMove(
    {
      status: request.status,
      agreementBlocked: request.agreementBlocked,
      pickupBlockedReason: request.pickupBlockedReason,
    },
    { readOnly: viewer.readOnly },
  );
  const labels = useRequestLabels(request);
  const assignee = request.assignedTo ? request.assigneeName?.trim() || "Unknown member" : null;
  return {
    request,
    journey,
    move: move && !move.blockedReason ? move : null,
    runMove,
    canSetPriority: canEditRequest(request, viewer),
    setPriority,
    assignee,
    project: request.projectId ? (request.projectName ?? "Unavailable Project") : null,
    labels,
  };
}

/** A value that opens something looks like the value at rest: no border, no fill until hovered or focused. */
function Quiet({ children, label, className, ...props }: ComponentProps<typeof Button> & { label: string }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      morph="plain"
      aria-label={label}
      {...props}
      className={["proto689-quiet", className].filter(Boolean).join(" ")}
    >
      {children}
    </Button>
  );
}

function StatusValue({ glyph }: { glyph: boolean }) {
  const { journey, move, runMove } = useFacts();
  const value = (
    <>
      {glyph && <StatusGlyph status={journey.status} />}
      <span>{journey.label}</span>
    </>
  );
  if (!move) return <span className="proto689-value">{value}</span>;
  return (
    <DropdownMenu
      label="Change status"
      items={[{ label: move.label, icon: <StatusGlyph status={move.to} />, onSelect: () => void runMove(move.move) }]}
      trigger={<Quiet label={`Status: ${journey.label}. Change status`}>{value}</Quiet>}
    />
  );
}

function PriorityValue({ glyph, suffix = false }: { glyph: boolean; suffix?: boolean }) {
  const { request, canSetPriority, setPriority } = useFacts();
  const priority = request.priority;
  const text = priority === "none" ? "No priority" : `${REQUEST_PRIORITY_LABELS[priority]}${suffix ? " priority" : ""}`;
  const value = (
    <>
      {glyph && (
        <span className="proto689-glyph" data-priority={priority}>
          <PriorityGlyph priority={priority} />
        </span>
      )}
      <span className={priority === "none" ? "proto689-muted" : undefined}>{text}</span>
    </>
  );
  if (!canSetPriority) return <span className="proto689-value">{value}</span>;
  return (
    <Select
      label="Priority"
      value={priority}
      options={priorityOptions}
      onValueChange={(next) => setPriority(next as typeof priority)}
      onContentKeyDown={(event) => event.stopPropagation()}
      trigger={<Quiet label={`Priority: ${REQUEST_PRIORITY_LABELS[priority]}`}>{value}</Quiet>}
    />
  );
}

function AssigneeValue({ glyph }: { glyph: boolean }) {
  const { assignee } = useFacts();
  if (!assignee)
    return (
      <span className="proto689-value">
        {glyph && <span className="proto689-nobody" aria-hidden="true" />}
        <span className="proto689-muted">No one yet</span>
      </span>
    );
  return (
    <span className="proto689-value">
      {glyph && <Avatar name={assignee} size="sm" className="proto689-avatar" aria-hidden="true" />}
      <span>{assignee}</span>
    </span>
  );
}

function ProjectValue({ glyph }: { glyph: boolean }) {
  const { request, project } = useFacts();
  return (
    <span className="proto689-value">
      {glyph && (
        <span className="proto689-glyph">
          <ProjectMarker projectId={request.projectId} />
        </span>
      )}
      <span className={project ? undefined : "proto689-muted"}>{project ?? "No Project"}</span>
    </span>
  );
}

function LabelsValue({ dots }: { dots: boolean }) {
  const { labels } = useFacts();
  if (!labels.length) return <span className="proto689-muted">None</span>;
  if (!dots) return <span>{labels.map((label) => label.name).join(", ")}</span>;
  return (
    <span className="proto689-labels">
      {labels.map((label) => (
        <span key={label.id} className="proto689-value">
          <span className="proto689-glyph">
            <LabelDot colour={label.colour} />
          </span>
          <span>{label.name}</span>
        </span>
      ))}
    </span>
  );
}

/** Who asked and when; who filed it too, when it was handed over to someone else (PD3). */
function RequesterCard({ data, headingId }: { data: RequestSidePanelData; headingId?: string }) {
  const { request } = useDetailRequest();
  const { requester } = data;
  const filedBy = request.creatorName && request.creatorName !== requester.name ? request.creatorName : null;
  const Name = headingId ? "h3" : "p";
  return (
    <div className="proto689-card" data-detail-requester="">
      <Avatar name={requester.name} size="lg" aria-hidden="true" />
      <div className="proto689-card-text">
        <Name id={headingId} className="proto689-card-name">
          {requester.name}
        </Name>
        <p className="proto689-card-meta">
          {requester.label && <span>{requester.label}</span>}
          <span>
            {filedBy ? `Filed by ${filedBy}, ` : "Requested "}
            <LocalTime iso={new Date(request.createdAt).toISOString()} day />
          </span>
        </p>
      </div>
    </div>
  );
}

/** Arc's Other conversations row: the title on one line, then its code, status and day. */
function RefRow({ request, glyph }: { request: RequestRef; glyph: boolean }) {
  return (
    <li>
      <Link href={`/requests/${request.id}`} className="proto689-ref">
        <span className="proto689-ref-title">{request.title}</span>
        <span className="proto689-ref-meta">
          <span className="proto689-code">{formatRequestCode(request.requestNumber)}</span>
          <span aria-hidden="true">·</span>
          <span className="proto689-value">
            {glyph && <StatusGlyph status={request.status} />}
            {statusLabel(request)}
          </span>
          {request.createdAt && (
            <>
              <span aria-hidden="true">·</span>
              <LocalTime iso={request.createdAt} day year={false} />
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

/** The Requester's other Requests without this one's follow-ups or parent (P1), or a line saying there are none (PD9). */
function othersOf(data: RequestSidePanelData) {
  const related = new Set([...data.followUps.map((f) => f.id), data.followUpOf?.id]);
  return data.others.filter((other) => !related.has(other.id)).slice(0, OTHERS_SHOWN);
}

function OthersList({ data, heading, glyph }: { data: RequestSidePanelData; heading: string; glyph: boolean }) {
  const others = othersOf(data);
  const name = data.requester.former ? "this person" : firstName(data.requester.name);
  return (
    <section className="proto689-block" aria-label={heading}>
      <h3 className="proto689-heading">{heading}</h3>
      {others.length ? (
        <ul className="proto689-refs">
          {others.map((other) => (
            <RefRow key={other.id} request={other} glyph={glyph} />
          ))}
        </ul>
      ) : (
        <p className="proto689-empty">First Request from {name}</p>
      )}
    </section>
  );
}

/** Direction 2, Facts (Arc's customer panel): the card, one labelled list of plain text, then the lists. */
function Facts({ data }: { data: RequestSidePanelData }) {
  const name = data.requester.former ? "this person" : firstName(data.requester.name);
  return (
    <>
      <RequesterCard data={data} />
      <dl className="proto689-facts">
        <dt>Status</dt>
        <dd>
          <StatusValue glyph={false} />
        </dd>
        <dt>Priority</dt>
        <dd>
          <PriorityValue glyph={false} />
        </dd>
        <dt>Assignee</dt>
        <dd>
          <AssigneeValue glyph={false} />
        </dd>
        <dt>Project</dt>
        <dd>
          <ProjectValue glyph={false} />
        </dd>
        <dt>Labels</dt>
        <dd>
          <LabelsValue dots={false} />
        </dd>
      </dl>
      {data.followUps.length > 0 && (
        <section className="proto689-block" aria-label="Follow-ups">
          <h3 className="proto689-heading">
            Follow-ups <span className="proto689-count">{data.followUps.length}</span>
          </h3>
          <ul className="proto689-refs">
            {data.followUps.map((f) => (
              <RefRow key={f.id} request={f} glyph={false} />
            ))}
          </ul>
        </section>
      )}
      <OthersList data={data} heading={`Other Requests from ${name}`} glyph={false} />
    </>
  );
}

/** Direction 3, Properties (Linear's issue sidebar): the card, then label-less rows led by their glyph, every row the
 * same shape whether it opens something or not. Follow-ups stay in the column; the panel holds only the person's. */
function Properties({ data }: { data: RequestSidePanelData }) {
  const { labels } = useFacts();
  const name = data.requester.former ? "this person" : firstName(data.requester.name);
  return (
    <>
      <RequesterCard data={data} />
      <ul className="proto689-rows" aria-label="Properties">
        <li>
          <StatusValue glyph />
        </li>
        <li>
          <PriorityValue glyph suffix />
        </li>
        <li>
          <AssigneeValue glyph />
        </li>
        <li>
          <ProjectValue glyph />
        </li>
        {labels.length > 0 && (
          <li>
            <LabelsValue dots />
          </li>
        )}
      </ul>
      <OthersList data={data} heading={`More from ${name}`} glyph />
    </>
  );
}

/** Direction 4, Two subjects (grouped by what each part is about): This Request (its properties without Status,
 * which the bar's stepper and the meta line say, then where it sits among its follow-ups), then the Requester (the
 * card, then their other Requests). */
function TwoSubjects({ data }: { data: RequestSidePanelData }) {
  const { request } = useDetailRequest();
  const lineage = data.followUpOf || data.followUps.length > 0;
  return (
    <>
      <section className="proto689-subject" aria-labelledby="proto689-this">
        <h3 id="proto689-this" className="proto689-subject-heading">
          This Request
        </h3>
        <dl className="proto689-facts" data-glyphs="">
          <dt>Priority</dt>
          <dd>
            <PriorityValue glyph />
          </dd>
          <dt>Assignee</dt>
          <dd>
            <AssigneeValue glyph />
          </dd>
          <dt>Project</dt>
          <dd>
            <ProjectValue glyph />
          </dd>
          <dt>Labels</dt>
          <dd>
            <LabelsValue dots />
          </dd>
        </dl>
        {lineage && (
          <div className="proto689-lineage" role="group" aria-label="Follow-ups">
            {data.followUpOf && (
              <ul className="proto689-refs">
                <RefRow request={data.followUpOf} glyph />
              </ul>
            )}
            <p className="proto689-here" data-indent={data.followUpOf ? "" : undefined} aria-current="page">
              <span className="proto689-code">{formatRequestCode(request.requestNumber)}</span> This Request
            </p>
            {data.followUps.length > 0 && (
              <ul className="proto689-refs" data-indent={data.followUpOf ? "2" : "1"}>
                {data.followUps.map((f) => (
                  <RefRow key={f.id} request={f} glyph />
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
      <section className="proto689-subject" aria-labelledby="proto689-who">
        <RequesterCard data={data} headingId="proto689-who" />
        <OthersList data={data} heading="Their other Requests" glyph />
      </section>
    </>
  );
}

export function Proto689Panel({ data, baseline }: { data: RequestSidePanelData | null; baseline: ReactNode }) {
  const variant = useProto689();
  if (variant === 1 || !data) return baseline;
  return (
    <div className="proto689" data-direction={variant} data-detail-side-panel="">
      {variant === 2 && <Facts data={data} />}
      {variant === 3 && <Properties data={data} />}
      {variant === 4 && <TwoSubjects data={data} />}
    </div>
  );
}
