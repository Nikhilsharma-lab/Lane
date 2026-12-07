"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { couldNotOpen, popupCode, usePopupCode } from "@/components/popup/lazy-popup";
import { Dialog, DialogContent } from "@/components/popup/adaptive-dialog";
import { Alert } from "@/components/arc/alert/alert";
import { Avatar } from "@/components/arc/avatar/avatar";
import { Button } from "@/components/arc/button/button";
import { SearchField } from "@/components/arc/search-field/search-field";
import { callAction } from "@/lib/action-call";
import type { AuthAnswer } from "@/lib/auth-answer";
import { emailAddressProblem } from "@/lib/email-address-rules";
import { thrownMessage, TRY_AGAIN } from "@/lib/failure-messages";
import type { WorkspacePermission } from "@/lib/auth-guard";
import {
  addsPaidSeat,
  type PaidSeatChange,
  type PendingInvitation,
  type WorkspaceMember,
} from "@/lib/member-role-rules";
import { followPeopleList, PEOPLE_LIST } from "./people-list";
import { RoleGuide } from "./role-guide";
import { SettingsBlock, SettingsGroup, SettingsRow, SettingsRowFailure, SettingsRowList } from "./settings-group";
import { createConfirmation } from "./workspace-rows-state";
import { InvitePeopleForm } from "./workspace-members-view-invite-form";
import { matches, withArticle } from "./workspace-members-view-model";
import { RemovePersonConfirmation } from "./workspace-members-view-remove-confirmation";
import { memberRow } from "./workspace-members-view-rows";
import members from "./members.module.css";

/** #215: loaded the first time a paid seat is confirmed, so the confirmation adds nothing to any first load. */
// If it can't load, Lane says so and nobody is added.
const seatDialogCode = popupCode(() => import("./paid-seat-dialog"));

/** `field: "email"`: the refusal is about the invite's address, so it belongs on the field. */
type Answer = { success?: true; error?: string; field?: "email" };

export type WorkspaceMembersViewProps = {
  people: WorkspaceMember[];
  /** Pending invitations; only an Admin is shown them. */
  invitations: PendingInvitation[];
  selfId: string;
  /** An Admin: invites, changes roles and revokes invitations. */
  canManage: boolean;
  /** `error`: the lists couldn't be read. */
  state: "ready" | "error";
  /** #215: while billing is enforced, adding a paid seat (Admin or Member) is confirmed first. */
  confirmPaidSeats?: boolean;
  onInvite: (email: string, role: WorkspacePermission, confirmedPaidSeat?: boolean) => Promise<Answer>;
  onChangeRole: (userId: string, role: WorkspacePermission, confirmedPaidSeat?: boolean) => Promise<Answer>;
  onRevoke: (invitationId: string) => Promise<Answer>;
  onRetry: () => void;
  /**
   * #381: an Admin removes anyone but themselves after a red confirmation naming the workspace; `onRemove` answers
   * success or an error code.
   */
  remove: { workspaceName: string; onRemove: (userId: string) => Promise<AuthAnswer> };
};

const FAILED = "Couldn’t reach Lane. Try again.";

/** Runs one change, so every answer is `{ success }` or `{ error }`. */
async function attempt(run: () => Promise<Answer>): Promise<Answer> {
  try {
    const answer = await callAction(run);
    return answer.success ? answer : { error: answer.error || FAILED, field: answer.field };
  } catch (thrown) {
    return { error: thrownMessage(thrown, FAILED) };
  }
}

/**
 * #210 Settings → Members, for Admins and Members (Viewers and Guests don't get this section). Everyone here sees
 * and searches the people and their roles. An Admin also invites one person at a time from Invite people, changes
 * anyone else's role, revokes pending invitations and removes people (#381).
 *
 * #288 (#325, accepted design A, stacked groups): search over People, Pending invitations below, then
 * "What each role can do" folded at the bottom. A failed role change or revoke says so on its row with Try
 * again, and the row keeps its role or invitation. The invite form's address and role stay while Settings switches
 * sections in place, and after a failed send; a sent invitation closes the form and appears under Pending invitations.
 *
 * #215: while billing is enforced (`confirmPaidSeats`), inviting a Member or Admin, or making a Guest or Viewer one,
 * first asks the Admin to confirm "This adds a paid seat". Cancelling changes nothing; focus goes back to the
 * control that asked.
 */
export function WorkspaceMembersView({
  people,
  invitations,
  selfId,
  canManage,
  state,
  confirmPaidSeats = false,
  onInvite,
  onChangeRole,
  onRevoke,
  onRetry,
  remove,
}: WorkspaceMembersViewProps) {
  const [query, setQuery] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<WorkspacePermission>("member");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [rowError, setRowError] = useState<{ id: string; message: string; retry: () => void } | null>(null);
  const [seat, setSeat] = useState<{ change: PaidSeatChange; add: () => void; returnTo: string } | null>(null);
  const [seatOpen, setSeatOpen] = useState(false);
  const seatDialog = usePopupCode(seatDialogCode, seatOpen, () => couldNotOpen("paid-seat", setSeatOpen));
  const searchRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const [removal] = useState(() => createConfirmation<WorkspaceMember>());
  const removing = useSyncExternalStore(removal.subscribe, removal.get, removal.get);
  // #395: the only Admin's "Make someone an Admin" lands focus on the People group.
  useEffect(followPeopleList, []);

  /** Runs `add` now, or once the Admin confirms the paid seat it adds. `returnTo` is the control focus goes back to. */
  function withSeat(
    from: WorkspacePermission | null,
    change: PaidSeatChange,
    returnTo: string,
    add: (confirmed: boolean) => void,
  ) {
    if (!confirmPaidSeats || !addsPaidSeat(from, change.role)) {
      add(false);
      return;
    }
    setSeat({ change, add: () => add(true), returnTo });
    setSeatOpen(true);
  }

  /** Clears the status line as a change starts, including the line a removal left. */
  function quiet() {
    setStatus("");
    removal.forget();
  }

  /** One change on a row: its failure stays on that row with Try again, which sends the same change once more. */
  async function runOnRow(key: string, change: () => Promise<Answer>, success: string) {
    setBusy(key);
    setRowError(null);
    quiet();
    const answer = await attempt(change);
    setBusy(null);
    if (answer.error)
      setRowError({
        id: key,
        message: answer.error,
        retry: () => {
          void runOnRow(key, change, success);
        },
      });
    else setStatus(success);
  }

  async function send(address: string, role: WorkspacePermission, confirmed: boolean) {
    setBusy("invite");
    quiet();
    const answer = await attempt(() => onInvite(address, role, confirmed || undefined));
    setBusy(null);
    if (!answer.error) {
      setEmail("");
      setInviteOpen(false);
      setStatus(`Invitation sent to ${address} as ${withArticle(role)}.`);
      return;
    }
    // The address's own problems (its format, or a duplicate) belong on the field; anything else is about the sending.
    if (answer.field === "email") {
      setFieldError(answer.error);
      emailRef.current?.focus();
    } else setInviteError(answer.error);
  }

  function invite(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setInviteError(null);
    const problem = emailAddressProblem(email);
    if (problem) {
      setFieldError(problem);
      emailRef.current?.focus();
      return;
    }
    const address = email.trim().toLowerCase();
    const role = inviteRole;
    withSeat(null, { kind: "invite", email: address, role }, "invite", (confirmed) => {
      void send(address, role, confirmed);
    });
  }

  function changeRole(person: WorkspaceMember, next: WorkspacePermission) {
    withSeat(person.role, { kind: "role", name: person.name, role: next }, person.userId, (confirmed) => {
      void runOnRow(
        person.userId,
        () => onChangeRole(person.userId, next, confirmed || undefined),
        `${person.name} is now ${withArticle(next)}.`,
      );
    });
  }

  const failure = (id: string) =>
    rowError?.id === id && <SettingsRowFailure title={rowError.message} onRetry={rowError.retry} />;
  const needle = query.trim().toLowerCase();
  const shown = people.filter((person) => matches(person, needle));
  // The count sits beside the group's name, outside what names the group.
  const count = (n: number) => (
    <>
      {" "}
      <span className={members.groupCount} aria-hidden="true">
        {n}
      </span>
    </>
  );
  // Nikhil (2026-11-23): a removal says so in the status line, as a role change does, until another change starts.
  const removed =
    removing.done && removing.target ? `${removing.target.name} was removed from ${remove.workspaceName}.` : "";

  return (
    <>
      <div className={members.membersBar}>
        <SearchField
          ref={searchRef}
          label="Search people"
          hideLabel
          placeholder="Search name or email"
          value={query}
          onValueChange={setQuery}
          autoComplete="off"
          spellCheck={false}
        />
        {canManage && (
          <Button
            type="button"
            disabled={state !== "ready"}
            onClick={() => {
              setInviteError(null);
              setInviteOpen(true);
            }}
          >
            Invite people
          </Button>
        )}
      </div>

      <SettingsGroup
        id={PEOPLE_LIST}
        tabIndex={-1}
        label={
          <>
            <span id="people-heading">People</span>
            {state === "ready" && count(shown.length)}
          </>
        }
        aria-labelledby="people-heading"
        description={
          canManage
            ? "Everyone in this workspace. Change someone’s role to change what they can do."
            : "Everyone in this workspace and their role. Only Admins invite people or change roles."
        }
      >
        {state === "error" && (
          <SettingsBlock>
            <Alert role="alert" tone="danger" title="People couldn’t be loaded" />
            <Button variant="secondary" size="sm" onClick={onRetry}>
              {TRY_AGAIN}
            </Button>
          </SettingsBlock>
        )}
        {state === "ready" &&
          (shown.length ? (
            <SettingsRowList label="People in this workspace">
              {shown.map((person) => memberRow(person, { selfId, canManage, busy, changeRole, removal, failure }))}
            </SettingsRowList>
          ) : (
            <SettingsBlock>
              <p>{needle ? `No one matches “${query.trim()}”.` : "No one is in this workspace yet."}</p>
              {needle && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuery("");
                    searchRef.current?.focus();
                  }}
                >
                  Show everyone
                </Button>
              )}
            </SettingsBlock>
          ))}
      </SettingsGroup>

      {/* While the lists can't be loaded, People says so and offers Try again; there are no invitations to show. */}
      {canManage && state !== "error" && (
        <SettingsGroup
          label={
            <>
              <span id="invitations-heading">Pending invitations</span>
              {state === "ready" && count(invitations.length)}
            </>
          }
          aria-labelledby="invitations-heading"
        >
          {state === "ready" &&
            (invitations.length ? (
              <SettingsRowList label="Pending invitations">
                {invitations.map((invitation) => (
                  <SettingsRow
                    as="li"
                    key={invitation.id}
                    leading={<Avatar name={invitation.email} size="sm" />}
                    label={invitation.email}
                    hint={`Invited as ${invitation.role ? withArticle(invitation.role) : "another role"}`}
                    control={
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={busy === invitation.id}
                        disabled={!!busy && busy !== invitation.id}
                        aria-label={`Revoke the invitation for ${invitation.email}`}
                        onClick={() => {
                          void runOnRow(
                            invitation.id,
                            () => onRevoke(invitation.id),
                            `The invitation for ${invitation.email} was revoked.`,
                          );
                        }}
                      >
                        Revoke
                      </Button>
                    }
                  >
                    {failure(invitation.id)}
                  </SettingsRow>
                ))}
              </SettingsRowList>
            ) : (
              <SettingsBlock>
                <p>No invitations are waiting.</p>
              </SettingsBlock>
            ))}
        </SettingsGroup>
      )}

      <p role="status" className={members.membersStatus}>
        {status || removed}
      </p>
      <RoleGuide />

      {canManage && (
        <Dialog open={inviteOpen} dismissible={busy !== "invite"} onOpenChange={setInviteOpen}>
          <DialogContent
            className={members.inviteDialog}
            title="Invite people"
            description="Lane emails them an invitation to this workspace."
          >
            <InvitePeopleForm
              email={email}
              role={inviteRole}
              confirmPaidSeats={confirmPaidSeats}
              busy={busy === "invite"}
              fieldError={fieldError}
              error={inviteError}
              emailRef={emailRef}
              onEmail={(value) => {
                setEmail(value);
                setFieldError(null);
              }}
              onRole={setInviteRole}
              onSubmit={invite}
            />
          </DialogContent>
        </Dialog>
      )}

      {seat && seatDialog && (
        <seatDialog.PaidSeatDialog
          change={seat.change}
          open={seatOpen}
          onOpenChange={setSeatOpen}
          returnTo={seat.returnTo}
          onConfirm={() => {
            setSeatOpen(false);
            seat.add();
          }}
        />
      )}

      {/* #381: the person stays named while the confirmation leaves; once they're gone from the list, focus goes to search. */}
      {removing.target && (
        <RemovePersonConfirmation
          person={removing.target}
          workspaceName={remove.workspaceName}
          open={removing.open}
          busy={removing.busy}
          error={removing.error}
          returnFocus={() => searchRef.current}
          onOpenChange={(open) => {
            if (!open) removal.dismiss();
          }}
          onConfirm={(person) => {
            setStatus("");
            void removal.confirm(() => remove.onRemove(person.userId));
          }}
        />
      )}
    </>
  );
}
