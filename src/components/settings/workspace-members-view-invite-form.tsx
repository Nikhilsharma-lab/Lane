"use client";

import type { FormEvent, Ref } from "react";
import { DialogClose } from "@/components/popup/adaptive-dialog";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { RadioGroup } from "@/components/arc/radio-group/radio-group";
import type { WorkspacePermission } from "@/lib/auth-guard";
import { INVITE_SEAT_NOTE } from "@/lib/member-role-rules";
import { isWorkspacePermission } from "@/lib/role-rules";
import { ROLE_OPTIONS } from "./workspace-members-view-model";
import members from "./members.module.css";

/**
 * #288 (D26, D27, D28): the one-person invite inside Invite people. The address takes the full width and shows its
 * problem on the field.
 */
export function InvitePeopleForm({
  email,
  role,
  confirmPaidSeats,
  busy,
  fieldError,
  error,
  emailRef,
  onEmail,
  onRole,
  onSubmit,
}: {
  email: string;
  role: WorkspacePermission;
  confirmPaidSeats: boolean;
  busy: boolean;
  fieldError: string | null;
  error: string | null;
  emailRef?: Ref<HTMLInputElement>;
  onEmail: (value: string) => void;
  onRole: (role: WorkspacePermission) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <form
      className={members.inviteForm}
      onSubmit={onSubmit}
      noValidate
      aria-label="Invite people"
      aria-busy={busy || undefined}
    >
      <Input
        ref={emailRef}
        label="Email address"
        type="email"
        name="email"
        autoComplete="off"
        spellCheck={false}
        value={email}
        readOnly={busy}
        error={fieldError ?? undefined}
        onChange={(event) => onEmail(event.target.value)}
      />
      <RadioGroup
        label="Role"
        name="invite-role"
        value={role}
        onValueChange={(value) => {
          if (isWorkspacePermission(value)) onRole(value);
        }}
        options={ROLE_OPTIONS}
      />
      <div className={members.inviteNotes}>
        <p>
          {INVITE_SEAT_NOTE}
          {confirmPaidSeats ? " You’ll confirm each paid seat before it’s added." : ""}
        </p>
        <p>PM, Designer and Developer are profile labels. They don’t change what anyone can do.</p>
      </div>
      {error && <Alert role="alert" tone="danger" title={error} />}
      <div className={members.inviteActions}>
        <DialogClose asChild>
          <Button type="button" variant="secondary" disabled={busy}>
            Cancel
          </Button>
        </DialogClose>
        <Button type="submit" loading={busy} data-seat-return="invite">
          Send invitation
        </Button>
      </div>
    </form>
  );
}
