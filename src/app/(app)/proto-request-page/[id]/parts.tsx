"use client";
// PROTOTYPE (#598), throwaway. The Request's sections as both new directions read them: the record's content, not
// its layout. Goal is Lane's real summary; the rest is a rough stand-in. Never port any of this into the real page.
import { useState, type ReactNode } from "react";
import { Check, Circle, CircleDot, FileText, Link as LinkIcon } from "lucide-react";
import { Alert } from "@/components/arc/alert/alert";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Textarea } from "@/components/arc/textarea/textarea";
import { ExpectedImpactSummary } from "@/components/requests/expected-impact-summary";
import { LinkedText } from "@/components/linked-text";
import { REQUEST_PRIORITY_LABELS, REQUEST_TYPE_LABELS } from "@/lib/request-constants";
import { formatAttachmentSize } from "@/lib/request-attachments";
import type { RequestDetailData } from "@/lib/data/requests";
import type { Journey } from "@/lib/request-journey";
import {
  codeOf,
  contextOf,
  journeySteps,
  problemOf,
  when,
  type NextStep,
  type ProtoProps,
  type Row,
  type useStubs,
} from "./shared";
import styles from "./parts.module.css";

type Stubs = ReturnType<typeof useStubs>;

export function ActionButton({ step, stubs }: { step: NextStep; stubs: Stubs }) {
  if (step.kind !== "action") return <span className={styles.waiting}>{step.words}</span>;
  if (stubs.acted) return <span className={styles.waiting}>{stubs.acted} (this tab only, nothing saved)</span>;
  return (
    <Button size="sm" disabled={Boolean(step.blocked)} onClick={() => stubs.act(`${step.label}: done`)}>
      {step.label}
    </Button>
  );
}

export function BlockedReason({ step }: { step: NextStep }) {
  if (step.kind !== "action" || !step.blocked) return null;
  return (
    <Alert tone="info" title="Can’t pick up yet">
      {step.blocked}
    </Alert>
  );
}

export function Section({
  id,
  title,
  count,
  children,
}: {
  id: string;
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className={styles.section} data-proto-section="">
      <h2 id={`${id}-heading`} className={styles.heading}>
        {title}
        {count !== undefined && <span className={styles.count}>{count}</span>}
      </h2>
      {children}
    </section>
  );
}

export function Problem({ detail }: { detail: RequestDetailData }) {
  const context = contextOf(detail);
  const { request } = detail;
  return (
    <Section id="problem" title="Problem to solve">
      <p className={styles.prose}>
        <LinkedText text={problemOf(detail)} />
      </p>
      {request.reframedProblem && (
        <details className={styles.disclosure}>
          <summary>Original Request</summary>
          <p className={styles.secondary}>
            <LinkedText text={request.description} />
          </p>
        </details>
      )}
      {context.length > 0 && (
        <dl className={styles.context}>
          {context.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>
                <LinkedText text={item.value} />
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Section>
  );
}

export function Goal({ detail }: { detail: RequestDetailData }) {
  const { request } = detail;
  const impact = request.expectedImpact ?? request.measurementDraft;
  if (impact) return <ExpectedImpactSummary id="goal" impact={impact} metricNames={request.metricNames} />;
  return (
    <Section id="goal" title="Goal">
      <p className={styles.secondary}>
        {request.noMeasurableImpactReason
          ? `No measurable impact: ${request.noMeasurableImpactReason}`
          : request.guestSubmission
            ? "A Guest files without a goal. The Member who takes it on sets one."
            : "No goal set yet."}
      </p>
    </Section>
  );
}

export function Prd({ detail }: { detail: RequestDetailData }) {
  const { request } = detail;
  if (!request.prdUrl && !request.prdFile)
    return (
      <Section id="prd" title="PRD or brief">
        <p className={styles.secondary}>None yet.</p>
      </Section>
    );
  return (
    <Section id="prd" title="PRD or brief">
      {request.prdUrl ? (
        <a className={styles.fileRow} href={request.prdUrl} target="_blank" rel="noopener noreferrer">
          <LinkIcon aria-hidden="true" />
          <span className={styles.ellipsis}>{request.prdUrl}</span>
        </a>
      ) : (
        <span className={styles.fileRow}>
          <FileText aria-hidden="true" />
          <span className={styles.ellipsis}>{request.prdFile!.fileName}</span>
        </span>
      )}
    </Section>
  );
}

export function Files({ detail }: { detail: RequestDetailData }) {
  if (!detail.attachments.length) return null;
  return (
    <Section id="files" title="Files" count={detail.attachments.length}>
      <ul className={styles.list}>
        {detail.attachments.map((file) => (
          <li key={file.id} className={styles.fileRow}>
            <FileText aria-hidden="true" />
            <span className={styles.ellipsis}>{file.fileName}</span>
            <span className={styles.secondary}>{formatAttachmentSize(file.sizeBytes)}</span>
          </li>
        ))}
      </ul>
    </Section>
  );
}

export function JourneySteps({ detail, journey }: { detail: RequestDetailData; journey: Journey }) {
  return (
    <Section id="journey" title="Journey">
      <ol className={styles.steps}>
        {journeySteps(detail, journey).map((step) => (
          <li key={step.status} data-state={step.state} className={styles.step}>
            {step.state === "past" ? (
              <Check aria-hidden="true" />
            ) : step.state === "current" ? (
              <CircleDot aria-hidden="true" />
            ) : (
              <Circle aria-hidden="true" />
            )}
            <span>
              <span className={styles.stepLabel}>
                {step.label}
                {step.state === "current" && <span className="sr-only"> (now)</span>}
              </span>
              {step.note && <span className={styles.secondary}>{step.note}</span>}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  );
}

export function Conversation({
  detail,
  viewer,
  stubs,
}: {
  detail: RequestDetailData;
  viewer: ProtoProps["viewer"];
  stubs: Stubs;
}) {
  const [draft, setDraft] = useState("");
  const all = [
    ...detail.comments.map((comment) => ({
      ...comment,
      authorName: comment.authorName ?? "Former member",
      createdAt: String(comment.createdAt),
    })),
    ...stubs.comments,
  ];
  return (
    <Section id="conversation" title="Conversation" count={all.length}>
      {all.length ? (
        <ol className={styles.comments}>
          {all.map((comment) => (
            <li key={comment.id} className={styles.comment}>
              <Avatar name={comment.authorName} size="sm" aria-hidden="true" />
              <div>
                <p className={styles.commentHead}>
                  <span className={styles.strong}>{comment.authorName}</span>
                  <span className={styles.secondary}>{when(comment.createdAt)}</span>
                </p>
                <p className={styles.prose}>{comment.body}</p>
              </div>
            </li>
          ))}
        </ol>
      ) : (
        <p className={styles.secondary}>No comments yet.</p>
      )}
      {viewer.role !== "viewer" && (
        <form
          className={styles.composer}
          onSubmit={(event) => {
            event.preventDefault();
            if (!draft.trim()) return;
            stubs.addComment(draft.trim(), viewer.name);
            setDraft("");
          }}
        >
          <Textarea
            label="Comment"
            hideLabel
            placeholder="Add a comment (this tab only, nothing saved)"
            value={draft}
            rows={2}
            onChange={(event) => setDraft(event.target.value)}
          />
          <Button type="submit" size="sm" variant="secondary">
            Comment
          </Button>
        </form>
      )}
    </Section>
  );
}

export function Facts({ detail, journey }: { detail: RequestDetailData; journey: Journey }) {
  const { request } = detail;
  return (
    <dl className={styles.facts}>
      <dt>Status</dt>
      <dd>{journey.label}</dd>
      <dt>Picked up by</dt>
      <dd>{request.assigneeName ?? "Nobody yet"}</dd>
      <dt>Priority</dt>
      <dd>{REQUEST_PRIORITY_LABELS[request.priority]}</dd>
      <dt>Project</dt>
      <dd>{request.projectName ?? "No Project"}</dd>
      <dt>Type</dt>
      <dd>{request.requestType ? REQUEST_TYPE_LABELS[request.requestType] : "Not set"}</dd>
      <dt>Filed</dt>
      <dd>
        {new Date(request.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
      </dd>
    </dl>
  );
}

export function RequesterCard({ detail }: { detail: RequestDetailData }) {
  const { request } = detail;
  const name = request.creatorName ?? "Former member";
  const takenOn = request.guestSubmission?.takenOnByName;
  return (
    <div className={styles.profile}>
      <Avatar name={name} size="lg" aria-hidden="true" />
      <div className={styles.profileText}>
        <p className={styles.strong}>{name}</p>
        <p className={styles.secondary}>
          {request.guestSubmission ? (takenOn ? `Guest. Taken on by ${takenOn}` : "Guest") : "Requester"}
        </p>
      </div>
    </div>
  );
}

/** Its follow-ups or the Request it follows up, and the Requester's other Requests, from the list's rows. */
export function Related({
  detail,
  rows,
  onOpen,
}: {
  detail: RequestDetailData;
  rows: Row[];
  onOpen: (id: string) => void;
}) {
  const { request } = detail;
  const original = request.followUpOf ? rows.find((row) => row.id === request.followUpOf) : undefined;
  const followUps = rows.filter((row) => row.followUpOf === request.id);
  const theirs = rows.filter((row) => row.creatorName === request.creatorName && row.id !== request.id).slice(0, 5);
  const first = (request.creatorName ?? "Former member").split(" ")[0];
  const item = (row: Row, meta: string) => (
    <li key={row.id}>
      <button type="button" className={styles.relatedRow} onClick={() => onOpen(row.id)}>
        <span className={styles.ellipsis}>{row.title}</span>
        <span className={styles.secondary}>{meta}</span>
      </button>
    </li>
  );
  return (
    <>
      {(original || followUps.length > 0) && (
        <div className={styles.block}>
          <h3 className={styles.blockTitle}>{original ? "Follows up" : `Follow-ups (${followUps.length})`}</h3>
          <ul className={styles.list}>{(original ? [original] : followUps).map((row) => item(row, codeOf(row)))}</ul>
        </div>
      )}
      <div className={styles.block}>
        <h3 className={styles.blockTitle}>Other Requests from {first}</h3>
        {theirs.length ? (
          <ul className={styles.list}>{theirs.map((row) => item(row, `${codeOf(row)}, ${when(row.createdAt)}`))}</ul>
        ) : (
          <p className={styles.secondary}>None you can see.</p>
        )}
      </div>
    </>
  );
}

export function Tags({ detail, journey }: { detail: RequestDetailData; journey: Journey }) {
  const { request } = detail;
  return (
    <span className={styles.tags}>
      <Badge size="sm" tone={journey.status === "closed" ? "success" : journey.status === "open" ? "neutral" : "info"}>
        {journey.label}
      </Badge>
      {request.followUpOf && <Badge size="sm">Follow-up</Badge>}
      {request.guestSubmission?.state === "waiting" && (
        <Badge size="sm" tone="warning">
          Waiting to be taken on
        </Badge>
      )}
    </span>
  );
}
