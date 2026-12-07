"use client";

import pickerLayout from "@/components/requests/request-picker-layout.module.css";
import { RequestLabelsPicker } from "@/components/requests/request-labels-picker";
import { requestLabelKeys, labelRequestType } from "@/lib/request-labels";
import type { Dispatch, RefObject, SetStateAction } from "react";
import type { FieldErrors, UseFormGetValues, UseFormRegister, UseFormSetFocus, UseFormSetValue } from "react-hook-form";
import { CheckIcon, PlusIcon, PaperclipIcon } from "lucide-react";

import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/arc/popover/popover";
import { ATTACHMENT_ACCEPT } from "@/lib/request-attachments";
import { USEFUL_LINK_MAX, type RequestInput } from "@/lib/request-schema";
import {
  ProjectPicker,
  RequestPriorityPicker,
  type useWorkspaceProjects,
  pickerPopoverProps,
} from "@/components/requests/request-property-pickers";
import { RequestReviewersPicker, type ReviewerChoice } from "@/components/requests/request-reviewers-picker";
import type { ExpectedImpactDraft } from "@/lib/request-impact";

import styles from "./intake-form.module.css";
import type { shownFields } from "./intake-form-model";

export function IntakeFormProperties({
  context,
  currentValues,
  draftEditedRef,
  setValue,
  checking,
  projects,
  onProjectBusyChange,
  errors,
  getValues,
  projectBusy,
  offerReviewers,
  reviewers,
  draftOwnerId,
  reviewersError,
  setReviewers,
  setReviewersError,
  reviewQuestion,
  setReviewQuestion,
  linkOpen,
  setLinkOpen,
  hasLink,
  setFocus,
  register,
  finishLink,
  attachFilesButtonRef,
  fileInputRef,
  addFiles,
}: {
  context: { orgId: string };
  currentValues: Pick<RequestInput, (typeof shownFields)[number]> & { expectedImpact: ExpectedImpactDraft | null };
  draftEditedRef: RefObject<boolean>;
  setValue: UseFormSetValue<RequestInput>;
  checking: boolean;
  projects: ReturnType<typeof useWorkspaceProjects>;
  onProjectBusyChange: (value: boolean) => void;
  errors: FieldErrors<RequestInput>;
  getValues: UseFormGetValues<RequestInput>;
  projectBusy: boolean;
  offerReviewers: boolean;
  reviewers: ReviewerChoice[];
  draftOwnerId: string;
  reviewersError: string | null;
  setReviewers: Dispatch<SetStateAction<ReviewerChoice[]>>;
  setReviewersError: Dispatch<SetStateAction<string | null>>;
  reviewQuestion: string;
  setReviewQuestion: Dispatch<SetStateAction<string>>;
  linkOpen: boolean;
  setLinkOpen: Dispatch<SetStateAction<boolean>>;
  hasLink: boolean;
  setFocus: UseFormSetFocus<RequestInput>;
  register: UseFormRegister<RequestInput>;
  finishLink: () => Promise<void>;
  attachFilesButtonRef: RefObject<HTMLButtonElement | null>;
  fileInputRef: RefObject<HTMLInputElement | null>;
  addFiles: (files: File[]) => void;
}) {
  return (
    <div className={styles.properties} aria-label="Request properties and supporting details">
      <ProjectPicker
        orgId={context.orgId}
        value={currentValues.projectId ?? null}
        onChange={(value) => {
          draftEditedRef.current = true;
          setValue("projectId", value, { shouldDirty: true, shouldValidate: true });
        }}
        disabled={checking}
        state={projects}
        onBusyChange={onProjectBusyChange}
        error={errors.projectId?.message}
      />
      <RequestLabelsPicker
        orgId={context.orgId}
        project={projects.projects.find((project) => project.id === currentValues.projectId)}
        value={requestLabelKeys(currentValues)}
        onChange={(keys) => {
          const value = labelRequestType(keys);
          setValue("labelKeys", keys, { shouldDirty: true, shouldValidate: true });
          draftEditedRef.current = true;
          const impact = getValues("expectedImpact");
          if (value !== "new_feature" && impact?.kind === "measurement" && impact.primary.noBaseline) {
            setValue(
              "expectedImpact",
              { ...impact, primary: { ...impact.primary, noBaseline: false } },
              { shouldDirty: true },
            );
          }
          setValue("requestType", value, { shouldDirty: true, shouldValidate: true });
        }}
        disabled={checking || projectBusy}
      />
      <RequestPriorityPicker
        value={currentValues.priority ?? "none"}
        onChange={(value) => {
          draftEditedRef.current = true;
          setValue("priority", value, { shouldDirty: true, shouldValidate: true });
        }}
        disabled={checking || projectBusy}
      />
      {offerReviewers && (
        <RequestReviewersPicker
          orgId={context.orgId}
          value={reviewers}
          excludeUserId={draftOwnerId}
          disabled={checking}
          error={reviewersError ?? undefined}
          onChange={(next) => {
            draftEditedRef.current = true;
            setReviewers(next);
            setReviewersError(null);
          }}
          question={reviewQuestion}
          onQuestionChange={(next) => {
            draftEditedRef.current = true;
            setReviewQuestion(next);
            setReviewersError(null);
          }}
        />
      )}
      <Popover open={linkOpen && !checking} onOpenChange={setLinkOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={checking}
            aria-invalid={Boolean(errors.usefulLink) || undefined}
          >
            <span className={styles.propertyContent}>
              {hasLink ? <CheckIcon aria-hidden="true" /> : <PlusIcon aria-hidden="true" />}
              <span>Add link</span>
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          {...pickerPopoverProps}
          inert={linkOpen ? undefined : true}
          aria-label="Related link"
          className={pickerLayout.formPanel}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            setFocus("usefulLink");
          }}
        >
          <Input
            label="Related link"
            id="intake-useful-link"
            type="url"
            inputMode="url"
            placeholder="https://…"
            maxLength={USEFUL_LINK_MAX}
            readOnly={checking}
            error={errors.usefulLink?.message}
            {...register("usefulLink")}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void finishLink();
              }
            }}
          />
          <div className={pickerLayout.formActions}>
            {hasLink && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  draftEditedRef.current = true;
                  setValue("usefulLink", "", { shouldDirty: true, shouldValidate: true });
                  setLinkOpen(false);
                }}
              >
                Remove link
              </Button>
            )}
            <Button type="button" variant="secondary" size="sm" onClick={() => void finishLink()}>
              Save link
            </Button>
          </div>
        </PopoverContent>
      </Popover>
      <Button
        ref={attachFilesButtonRef}
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => fileInputRef.current?.click()}
        disabled={checking}
      >
        <span className={styles.propertyContent}>
          <PaperclipIcon aria-hidden="true" />
          <span>Attach files</span>
        </span>
      </Button>
      <input
        ref={fileInputRef}
        type="file"
        aria-label="Choose Request files"
        tabIndex={-1}
        multiple
        accept={ATTACHMENT_ACCEPT}
        className="sr-only"
        disabled={checking}
        onChange={(event) => {
          addFiles(Array.from(event.target.files ?? []));
          event.target.value = "";
        }}
      />
    </div>
  );
}
