// One seeded Request as a database row. A Measuring Request gets the release record the release action would have
// written; a Closed one also gets the closing result, built with the app's own releaseWindow and agreedResult.

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { agreedAudience } from "../../src/lib/measurement-audience";
import { agreedResult, type OutcomeClosure } from "../../src/lib/request-outcome";
import {
  releaseWindow,
  valueBeforeReleaseOf,
  type ReleaseChange,
  type ReleaseState,
} from "../../src/lib/request-release";
import { at, dayOf, labelId, personId, projectId } from "./demo-cast";
import type { Seed } from "./demo-request-shape";

const sha256 = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function requestRow(
  r: Seed,
  orgId: string,
  requestIds: Record<string, string>,
  json: (value: unknown) => postgres.Parameter,
) {
  const id = requestIds[r.key];
  const created = at(r.created, 9);
  const pickedUp = r.pickedUp === undefined ? null : at(r.pickedUp, 11);
  const done = r.done === undefined ? null : at(r.done, 16);
  const status = done ? "done" : pickedUp ? "in_progress" : "open";
  const requester = r.guest?.takenOn ? r.guest.takenOn[0] : r.by;
  const goal = r.goal ?? null;

  let releaseState: ReleaseState | null = null;
  let outcome: OutcomeClosure | null = null;
  if (r.release) {
    if (!goal || !done || !r.assignee) throw new Error(`${r.key}: a release needs a goal, Done and an assignee.`);
    const releasedAt = at(r.release.days, 13);
    const exposureDate = dayOf(releasedAt);
    const before = valueBeforeReleaseOf(goal);
    const change: ReleaseChange = {
      kind: "release",
      exposureDate,
      evidence: r.release.evidence,
      audienceConfirmed: true,
      ...(before.required
        ? { valueBeforeRelease: { value: r.release.before ?? before.current, unit: before.unit } }
        : {}),
    };
    const release = {
      exposureDate,
      evidence: r.release.evidence,
      audience: agreedAudience({ expectedImpact: goal }),
      ...releaseWindow(goal, exposureDate),
    };
    releaseState = {
      version: 1,
      ownerId: personId[requester],
      release,
      history: [
        {
          operationId: randomUUID(),
          fingerprint: sha256({ requestId: id, change }),
          actorId: personId[r.assignee],
          at: releasedAt.toISOString(),
          input: change,
          previousRelease: null,
          release,
          previousOwnerId: personId[requester],
          ownerId: personId[requester],
          revision: 1,
        },
      ],
    };
    if (r.closure) {
      const closedAt = at(r.closure.days, 14);
      const agreed = agreedResult(goal);
      const observedTo = release.dueDate < dayOf(closedAt) ? release.dueDate : dayOf(closedAt);
      const primary =
        typeof r.closure.actual === "boolean"
          ? { kind: "pass_fail" as const, passed: r.closure.actual }
          : { kind: "numeric" as const, actual: r.closure.actual, unit: agreed.unit };
      const actuals = r.closure.guardrails ?? [];
      if (actuals.length !== agreed.guardrails.length) throw new Error(`${r.key}: one actual per guardrail.`);
      const change = {
        kind: "measured",
        primary: typeof r.closure.actual === "boolean" ? primary : { kind: "numeric", actual: r.closure.actual },
        guardrails: actuals,
        evidence: r.closure.evidence,
        observedFrom: exposureDate,
        observedTo,
        ...(r.closure.learned ? { learned: r.closure.learned } : {}),
      };
      outcome = {
        version: 1,
        kind: "measured",
        actorId: personId[requester],
        ownerId: personId[requester],
        closedAt: closedAt.toISOString(),
        operationId: randomUUID(),
        fingerprint: sha256({ requestId: id, change }),
        expected: goal,
        release,
        primary,
        guardrails: agreed.guardrails.map((guardrail, i) => ({ ...guardrail, actual: actuals[i] })),
        evidence: r.closure.evidence,
        observedFrom: exposureDate,
        observedTo,
        ...(r.closure.learned ? { learned: r.closure.learned } : {}),
        revision: 2,
      };
    }
  }

  const lastComment = Math.min(...(r.comments ?? []).map(([, days]) => days), r.created);
  const lastChange = Math.min(
    r.closure?.days ?? Infinity,
    r.release?.days ?? Infinity,
    r.done ?? Infinity,
    r.pickedUp ?? Infinity,
    lastComment,
  );
  return {
    id,
    org_id: orgId,
    title: r.title,
    description: r.description,
    created_by: personId[r.by],
    project_id: r.project ? projectId[r.project] : null,
    request_type: r.type ?? null,
    label_keys: r.labels ? [...(r.type ? [r.type] : []), ...r.labels.map((key) => labelId[key])] : null,
    priority: r.priority ?? "none",
    classification: r.gate?.classification ?? "problem",
    reframed_problem: r.gate?.problem ?? null,
    extracted_solution: r.gate?.solution ?? null,
    expected_impact: goal ? json(goal) : null,
    no_measurable_impact_reason: r.noImpact ?? null,
    prd_url: r.prd ? `https://docs.google.com/document/d/${randomBytes(22).toString("base64url")}/edit` : null,
    affected_people: r.affected ?? null,
    observed_evidence: r.evidence ?? null,
    useful_link: r.link ?? null,
    guest_submission: !!r.guest,
    taken_on_by: r.guest?.takenOn ? personId[r.guest.takenOn[0]] : null,
    taken_on_at: r.guest?.takenOn ? at(r.guest.takenOn[1], 12) : null,
    follow_up_of: r.followUpOf ? requestIds[r.followUpOf] : null,
    status,
    assigned_to: r.assignee ? personId[r.assignee] : null,
    picked_up_at: pickedUp,
    done_at: done,
    release_state: releaseState ? json(releaseState) : null,
    outcome_closure: outcome ? json(outcome) : null,
    agreement_revision: outcome ? 2 : releaseState ? 1 : 0,
    created_at: created,
    updated_at: at(lastChange, 17),
  };
}
