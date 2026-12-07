"use client";

import {
  useEffectEvent,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ComponentProps,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import type { useStableRouter } from "@/components/shell/stable-router";
import type { useToastStack } from "@/components/arc/toast-stack/toast-stack";
import { clearIntakeDraft } from "@/lib/intake-draft";
import { validateAttachmentMetadata, validateAttachmentSelection } from "@/lib/request-attachments";
import type { OverviewRequest } from "@/lib/request-overview";
import { clearUnfinishedUploads, readUnfinishedUploads, writeUnfinishedUploads } from "@/lib/unfinished-uploads";
import { requestCreatedToast } from "@/components/requests/request-created-toast";
import type { useServerRefresh } from "@/components/requests/use-optimistic-action";
import { callAction } from "@/lib/action-call";

import { discardAttachmentUpload, finalizeAttachmentUpload, prepareAttachmentUpload } from "./attachment-actions";
import { createIntakeSession, type QueuedAttachment } from "./intake-uploads";
import { uploadToSignedUrl } from "./intake-uploads-signed-url";
import { withoutPrdFile } from "./prd-file-choice";
import type RequestEditor from "./intake-form";
import type { Stage } from "./intake-form-model";

type Props = ComponentProps<typeof RequestEditor>;

export function useIntakeFormSession({
  draftScope,
  context,
  formStage,
  setStage,
  queuedAttachments,
  editing,
  refresh,
  onCreated,
  createdRow,
  toast,
  router,
  onBusyChange,
  projectInFlightRef,
  metricInFlightRef,
  validationInFlight,
  onCancelCheckChange,
  focusAfterCompose,
  setFileFailure,
  setAttachments,
  setProjectBusy,
  setMetricBusy,
}: {
  draftScope: string;
  context: { orgId: string };
  formStage: Stage;
  setStage: Dispatch<SetStateAction<Stage>>;
  queuedAttachments: QueuedAttachment[];
  editing: Props["editing"];
  refresh: ReturnType<typeof useServerRefresh>;
  onCreated: Props["onCreated"];
  createdRow: RefObject<OverviewRequest | null>;
  toast: ReturnType<typeof useToastStack>["toast"];
  router: ReturnType<typeof useStableRouter>;
  onBusyChange: Props["onBusyChange"];
  projectInFlightRef: RefObject<boolean>;
  metricInFlightRef: RefObject<boolean>;
  validationInFlight: RefObject<boolean>;
  onCancelCheckChange: Props["onCancelCheckChange"];
  focusAfterCompose: RefObject<"title" | "submit" | "none">;
  setFileFailure: Dispatch<SetStateAction<string | null>>;
  setAttachments: Dispatch<SetStateAction<QueuedAttachment[]>>;
  setProjectBusy: Dispatch<SetStateAction<boolean>>;
  setMetricBusy: Dispatch<SetStateAction<boolean>>;
}) {
  // One owner for this keyed form. Hiding the retained portal does not detach it.
  const [session] = useState(() =>
    createIntakeSession({
      scope: draftScope,
      prepare: (input) => callAction(() => prepareAttachmentUpload(input, context)),
      finalize: (input) => callAction(() => finalizeAttachmentUpload(input, context)),
      discard: (input) => callAction(() => discardAttachmentUpload(input, context)),
      put: uploadToSignedUrl,
      record: {
        read: () => readUnfinishedUploads(window.sessionStorage, draftScope),
        write: (record) => writeUnfinishedUploads(window.sessionStorage, draftScope, record),
        clear: () => clearUnfinishedUploads(window.sessionStorage, draftScope),
      },
      clearDraft: () => clearIntakeDraft(window.sessionStorage, draftScope),
    }),
  );
  const uploadState = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const createdRequestId = uploadState.requestId;
  const attachments = createdRequestId ? uploadState.files : queuedAttachments;
  const lostUploads = uploadState.lost;
  const mutationBusy = uploadState.busy;
  const stage: Stage =
    uploadState.phase === "idle"
      ? formStage
      : uploadState.phase === "saving"
        ? "creating"
        : uploadState.phase === "recovery"
          ? "attachment_recovery"
          : uploadState.phase === "reconciling"
            ? "uploads_checking"
            : uploadState.phase === "lost"
              ? "uploads_lost"
              : uploadState.phase;
  function finishCreatedRequest(requestId: string, { open = false }: { open?: boolean } = {}) {
    setStage("complete");
    if (editing) {
      editing.onSaved();
      refresh();
      return;
    }
    if (onCreated) {
      onCreated(requestId, { open, created: createdRow.current?.id === requestId ? createdRow.current : undefined });
      return;
    }
    if (!open) toast(requestCreatedToast({}));
    router.push(`/requests/${requestId}`);
  }

  const presentation = useEffectEvent(() => ({
    busy: (value: boolean) =>
      onBusyChange?.(value || projectInFlightRef.current || metricInFlightRef.current || validationInFlight.current),
    finish: (id: string, options?: { open?: boolean }) => finishCreatedRequest(id, options),
    cancelCheck: (cancel: (() => boolean) | null) =>
      onCancelCheckChange?.(
        cancel
          ? () => {
              if (!cancel()) return;
              focusAfterCompose.current = "submit";
              setStage("compose");
            }
          : null,
      ),
  }));
  useLayoutEffect(() => {
    session.attach(presentation());
    return () => {
      void session.detach();
    };
  }, [session]);
  useLayoutEffect(() => {
    session.bind(presentation());
    session.syncBusy();
  });

  function addFiles(files: File[]) {
    setFileFailure(null);
    const next = files.map((file) => ({
      fileName: file.name,
      mimeType: file.type,
      sizeBytes: file.size,
    }));

    for (const metadata of next) {
      const validation = validateAttachmentMetadata(metadata);
      if (!validation.valid) {
        setFileFailure(validation.message);
        return;
      }
    }

    const selection = validateAttachmentSelection([
      ...withoutPrdFile(attachments).map((attachment) => ({
        fileName: attachment.file.name,
        mimeType: attachment.file.type,
        sizeBytes: attachment.file.size,
      })),
      ...next,
    ]);
    if (!selection.valid) {
      setFileFailure(selection.message);
      return;
    }

    setAttachments((current) => [
      ...current,
      ...files.map((file) => ({
        key: crypto.randomUUID(),
        file,
        status: "queued" as const,
        progress: 0,
        attachmentId: null,
        error: null,
      })),
    ]);
  }

  function removeQueuedFile(key: string) {
    setAttachments((current) => current.filter((attachment) => attachment.key !== key));
    setFileFailure(null);
  }

  function openLostRequest() {
    session.openLost();
  }
  function dismissLostUploads() {
    session.dismissLost();
  }

  async function retryAttachments(failed: QueuedAttachment[]) {
    await session.retry(failed.map((file) => file.key));
  }
  async function retryFailedFiles() {
    await session.retry();
  }
  async function removeFailedFile(attachment: QueuedAttachment) {
    await session.remove(attachment.key);
  }
  async function continueWithoutFailedFiles() {
    await session.continueWithout();
  }

  function onProjectBusyChange(value: boolean) {
    projectInFlightRef.current = value;
    setProjectBusy(value);
    session.syncBusy();
  }

  function onMetricBusyChange(value: boolean) {
    metricInFlightRef.current = value;
    setMetricBusy(value);
    session.syncBusy();
  }
  return {
    session,
    uploadState,
    createdRequestId,
    attachments,
    lostUploads,
    mutationBusy,
    stage,
    addFiles,
    removeQueuedFile,
    openLostRequest,
    dismissLostUploads,
    retryAttachments,
    retryFailedFiles,
    removeFailedFile,
    continueWithoutFailedFiles,
    onProjectBusyChange,
    onMetricBusyChange,
  };
}
