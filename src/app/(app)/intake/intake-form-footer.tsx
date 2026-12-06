"use client";

import type { ComponentProps, Dispatch, ReactNode, RefObject, SetStateAction } from "react";

import { Button } from "@/components/arc/button/button";
import type { RequestInput } from "@/lib/request-schema";

import styles from "./intake-form.module.css";

import type { GateFailure } from "./gate-failure";
import type RequestEditor from "./intake-form";
import type { Stage } from "./intake-form-model";

export function IntakeFormComposeFooter({
  descriptionUnchanged,
  resetNote,
  guardrailEditing,
  checking,
  shortcut,
  submitRef,
  formId,
  projectBusy,
  metricBusy,
  editing,
}: {
  descriptionUnchanged: boolean;
  resetNote: string | null;
  guardrailEditing: boolean;
  checking: boolean;
  shortcut: ReactNode;
  submitRef: RefObject<HTMLButtonElement | null>;
  formId: string;
  projectBusy: boolean;
  metricBusy: boolean;
  editing: ComponentProps<typeof RequestEditor>["editing"];
}) {
  return (
    <footer className={styles.footer}>
      {descriptionUnchanged && resetNote && !guardrailEditing && (
        <p id="intake-review-reset" className={styles.resetNote}>
          {resetNote}
        </p>
      )}
      <div className={styles.actions}>
        {guardrailEditing && !checking && (
          <p id="intake-guardrail-pending" className={styles.footerNote}>
            Complete or remove the guardrail to review your Request.
          </p>
        )}
        {shortcut}
        <Button
          ref={submitRef}
          type="submit"
          form={formId}
          disabled={projectBusy || metricBusy || guardrailEditing}
          loading={checking}
          aria-keyshortcuts="Meta+Enter Control+Enter"
          aria-describedby={
            guardrailEditing && !checking
              ? "intake-guardrail-pending"
              : descriptionUnchanged && resetNote
                ? "intake-review-reset"
                : undefined
          }
        >
          {descriptionUnchanged ? (editing?.saveLabel ?? "Save changes") : "Review Request"}
        </Button>
      </div>
    </footer>
  );
}

export function IntakeFormReviewFooter({
  resetNote,
  setFailure,
  setStage,
  creating,
  editing,
  shortcut,
  failure,
  source,
  checkFraming,
  onConfirm,
}: {
  resetNote: string | null;
  setFailure: Dispatch<SetStateAction<GateFailure | null>>;
  setStage: Dispatch<SetStateAction<Stage>>;
  creating: boolean;
  editing: ComponentProps<typeof RequestEditor>["editing"];
  shortcut: ReactNode;
  failure: GateFailure | null;
  source: RequestInput;
  checkFraming: (data: RequestInput) => Promise<void>;
  onConfirm: (unchangedSource?: RequestInput) => Promise<void>;
}) {
  return (
    <footer className={styles.footer}>
      {resetNote && (
        <p id="intake-review-reset" className={styles.resetNote}>
          {resetNote}
        </p>
      )}
      <div className={styles.actions}>
        <Button
          type="button"
          variant="ghost"
          className={styles.lead}
          onClick={() => {
            setFailure(null);
            setStage("compose");
          }}
          disabled={creating}
        >
          {editing?.backLabel ?? "Edit Request"}
        </Button>
        {!creating && shortcut}
        <Button
          type="button"
          aria-describedby={resetNote ? "intake-review-reset" : undefined}
          onClick={
            failure?.code === "review_expired" ? () => source && void checkFraming(source) : () => void onConfirm()
          }
          loading={creating}
          aria-keyshortcuts="Meta+Enter Control+Enter"
        >
          {failure?.code === "review_expired" && !creating
            ? "Review again"
            : editing
              ? (editing.saveLabel ?? "Save changes")
              : "Create Request"}
        </Button>
      </div>
    </footer>
  );
}
