"use client";

import type { ReactNode } from "react";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Badge } from "@/components/arc/badge/badge";
import { Button } from "@/components/arc/button/button";
import { Select } from "@/components/arc/select/select";
import type { WorkspacePermission } from "@/lib/auth-guard";
import type { WorkspaceMember } from "@/lib/member-role-rules";
import { isWorkspacePermission } from "@/lib/role-rules";
import { SettingsRow } from "./settings-group";
import type { Confirmation } from "./workspace-rows-state";
import { roleName, ROLE_OPTIONS } from "./workspace-members-view-model";
import styles from "./settings.module.css";
import members from "./members.module.css";

const OWN_ROLE = "Your own role can’t be changed here. Ask another Admin to change it.";

export function memberRow(
  person: WorkspaceMember,
  {
    selfId,
    canManage,
    busy,
    changeRole,
    removal,
    failure,
  }: {
    selfId: string;
    canManage: boolean;
    busy: string | null;
    changeRole: (person: WorkspaceMember, next: WorkspacePermission) => void;
    removal: Confirmation<WorkspaceMember>;
    failure: (id: string) => ReactNode;
  },
) {
  const self = person.userId === selfId;
  const label = `Role for ${person.name}`;
  // An Admin's own role shows greyed, and its row says why (#325: no one changes their own role).
  const ownNote = canManage && self ? `own-role-${person.userId}` : undefined;
  const role =
    canManage && person.role ? (
      <Select
        label={label}
        value={person.role}
        options={ROLE_OPTIONS}
        disabled={self || busy === person.userId}
        onContentKeyDown={(event) => event.stopPropagation()}
        onValueChange={(next) => {
          if (next !== person.role && isWorkspacePermission(next)) changeRole(person, next);
        }}
        trigger={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={self}
            loading={busy === person.userId}
            aria-label={`${label}: ${roleName(person.role)}`}
            aria-describedby={ownNote}
            data-seat-return={person.userId}
          >
            {roleName(person.role)}
          </Button>
        }
      />
    ) : (
      <Badge>{roleName(person.role)}</Badge>
    );
  return (
    <SettingsRow
      as="li"
      key={person.userId}
      leading={<Avatar name={person.name} size="sm" />}
      label={
        <>
          {person.name}
          {self && <span className={members.you}> (you)</span>}
        </>
      }
      hint={person.email}
      control={
        canManage && !self ? (
          <>
            {role}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove ${person.name}`}
              onClick={() => removal.ask(person)}
            >
              Remove
            </Button>
          </>
        ) : (
          role
        )
      }
    >
      {ownNote && (
        <p id={ownNote} className={styles.note}>
          {OWN_ROLE}
        </p>
      )}
      {failure(person.userId)}
    </SettingsRow>
  );
}
