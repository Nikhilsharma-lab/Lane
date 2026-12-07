"use client";

import { PermanentActionConfirmation } from "@/components/popup/permanent-action-confirmation";
import { Alert } from "@/components/arc/alert/alert";
import type { WorkspaceMember } from "@/lib/member-role-rules";
import { firstName } from "./workspace-members-view-model";

/** #381 (#346): "Remove <name>?", in the accepted prototype's words, with a red Remove <first name>. */
export function RemovePersonConfirmation({
  person,
  workspaceName,
  open,
  busy,
  error,
  returnFocus,
  onOpenChange,
  onConfirm,
}: {
  person: WorkspaceMember;
  workspaceName: string;
  open: boolean;
  busy: boolean;
  error: string | null;
  returnFocus: () => HTMLElement | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: (person: WorkspaceMember) => void;
}) {
  return (
    <PermanentActionConfirmation
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      returnFocus={returnFocus}
      title={`Remove ${person.name}?`}
      description={`${person.name} loses access to ${workspaceName} straight away. Their Requests, comments and history stay.`}
      confirmLabel={`Remove ${firstName(person.name)}`}
      onConfirm={() => onConfirm(person)}
    >
      {error && <Alert role="alert" tone="danger" title={error} />}
    </PermanentActionConfirmation>
  );
}
