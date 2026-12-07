"use client";

import type { ComponentProps, Dispatch, RefObject, SetStateAction } from "react";
import { useWatch, type Control, type UseFormSetValue } from "react-hook-form";

import { hasPrd } from "@/lib/request-prd";
import type { RequestInput } from "@/lib/request-schema";

import type RequestEditor from "./intake-form";
import type { QueuedAttachment } from "./intake-uploads";
import { withoutPrdFile, withPrdFile } from "./prd-file-choice";

/** The Request form's "PRD or brief" field (#532, #533, #535): its value, its file and a Follow-up's parent offer. */
export function useIntakeFormPrd({
  control,
  setValue,
  isSubmitted,
  draftEditedRef,
  attachments,
  setAttachments,
  editing,
}: {
  control: Control<RequestInput>;
  setValue: UseFormSetValue<RequestInput>;
  isSubmitted: boolean;
  draftEditedRef: RefObject<boolean>;
  attachments: QueuedAttachment[];
  setAttachments: Dispatch<SetStateAction<QueuedAttachment[]>>;
  editing: ComponentProps<typeof RequestEditor>["editing"];
}) {
  // #532: the PRD link sits outside the goal, so switching Goal cards never loses it.
  const prdUrl = useWatch({ control, name: "prdUrl" }) ?? "";
  // #533: or a file, which waits with the attachments and uploads as the PRD after saving; an Edit keeps the saved
  // file while `prdFile` says the PRD is a file. A link and a file replace each other.
  const prdIsFile = useWatch({ control, name: "prdFile" }) ?? false;
  const fromParent = useWatch({ control, name: "prdFromParent" }) ?? false;
  const choosePrd = (link: string, file?: File, prdFromParent = false) => {
    draftEditedRef.current = true;
    setAttachments((current) => (file ? withPrdFile(current, file) : withoutPrdFile(current)));
    setValue("prdFile", Boolean(file), { shouldDirty: true });
    setValue("prdFromParent", prdFromParent, { shouldDirty: true });
    setValue("prdUrl", link, { shouldDirty: true, shouldValidate: isSubmitted });
  };
  // #535: a Follow-up's Edit offers its parent's PRD while the saved Request has none; the edit copies it on save.
  const prdParent = editing?.request;
  const prdReuse = {
    parent: prdParent && !hasPrd(prdParent) ? (prdParent.parentPrd ?? null) : null,
    fromParent,
    onUseParent: () => choosePrd("", undefined, true),
  };
  const fileName =
    attachments.find((attachment) => attachment.prd)?.file.name ??
    (prdIsFile ? (editing?.request.prdFile?.fileName ?? null) : null);
  return {
    prd: {
      value: prdUrl,
      fileName,
      onChange: (link: string) => choosePrd(link),
      onFile: (file: File) => choosePrd("", file),
    },
    prdReuse,
  };
}

export type IntakeFormPrd = ReturnType<typeof useIntakeFormPrd>;
