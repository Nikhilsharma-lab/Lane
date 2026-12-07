"use client";

import type { RefObject } from "react";
import { RotateCcwIcon } from "lucide-react";

import { Button } from "@/components/arc/button/button";
import { IntakeAttachmentList } from "@/components/requests/intake-attachment-list";
import { cn } from "@/lib/utils";
import type { UnfinishedUploads } from "@/lib/unfinished-uploads";

import styles from "./intake-form.module.css";

import type { createIntakeSession, QueuedAttachment } from "./intake-uploads";
import { Placeholder } from "@/components/loading/placeholder";
import { reveal, type Stage } from "./intake-form-model";

export function IntakeFormUploads({
  stage,
  headingRef,
  hasPendingUploads,
  attachments,
  mutationBusy,
  retryAttachments,
  removeFailedFile,
  retryFailedFiles,
  continueWithoutFailedFiles,
  session,
}: {
  stage: Stage;
  headingRef: RefObject<HTMLHeadingElement | null>;
  hasPendingUploads: boolean;
  attachments: QueuedAttachment[];
  mutationBusy: boolean;
  retryAttachments: (failed: QueuedAttachment[]) => Promise<void>;
  removeFailedFile: (attachment: QueuedAttachment) => Promise<void>;
  retryFailedFiles: () => Promise<void>;
  continueWithoutFailedFiles: () => Promise<void>;
  session: ReturnType<typeof createIntakeSession>;
}) {
  return (
    <div className={cn(reveal, "space-y-6")}>
      <header className="space-y-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-medium" data-composer-autofocus="">
          {stage === "uploading"
            ? "Uploading files"
            : hasPendingUploads
              ? "Some files weren’t uploaded"
              : "Your Request is ready"}
        </h2>
        <p className={cn("text-sm leading-relaxed", "text-muted-foreground")}>
          {stage === "uploading"
            ? "Keep this tab open while the selected files upload."
            : hasPendingUploads
              ? "One or more files need attention. Retry them, remove them, or continue without them."
              : "Your Request is saved. Open it to continue."}
        </p>
      </header>

      <IntakeAttachmentList
        items={attachments}
        mode={stage === "uploading" ? "uploading" : "recovery"}
        disabled={mutationBusy}
        onRetry={(item) => retryAttachments([item])}
        onRemove={removeFailedFile}
        emptyFocusRef={headingRef}
      />

      {stage === "attachment_recovery" && hasPendingUploads && (
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="button" className="sm:flex-1" onClick={() => void retryFailedFiles()} disabled={mutationBusy}>
            <RotateCcwIcon aria-hidden="true" data-icon="inline-start" />
            Retry failed files
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="sm:flex-1"
            onClick={() => void continueWithoutFailedFiles()}
            disabled={mutationBusy}
          >
            Skip failed files
          </Button>
        </div>
      )}
      {stage === "attachment_recovery" && !hasPendingUploads && (
        <Button type="button" onClick={() => void session.continueWithout({ open: true })}>
          Open Request
        </Button>
      )}
    </div>
  );
}

export function IntakeFormFilesChecking() {
  return <Placeholder label="Checking your files" lines={3} />;
}

export function IntakeFormLostFiles({
  headingRef,
  lostUploads,
  openLostRequest,
  session,
  mutationBusy,
  dismissLostUploads,
}: {
  headingRef: RefObject<HTMLHeadingElement | null>;
  lostUploads: UnfinishedUploads;
  openLostRequest: () => void;
  session: ReturnType<typeof createIntakeSession>;
  mutationBusy: boolean;
  dismissLostUploads: () => void;
}) {
  return (
    <div className={cn(reveal, "space-y-6")}>
      <header className="space-y-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-lg font-medium" data-composer-autofocus="">
          Some files weren’t added
        </h2>
        <p className={styles.intro}>
          Your Request is saved. These files did not finish uploading, and their contents are no longer available here.
          Check the Request before adding them again.
        </p>
      </header>
      <IntakeAttachmentList items={lostUploads.files} mode="lost" />
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={openLostRequest}>
          Open Request
        </Button>
        <Button type="button" variant="secondary" onClick={() => void session.recover()} disabled={mutationBusy}>
          Retry cleanup
        </Button>
        <Button type="button" variant="ghost" onClick={dismissLostUploads}>
          Dismiss
        </Button>
      </div>
    </div>
  );
}
