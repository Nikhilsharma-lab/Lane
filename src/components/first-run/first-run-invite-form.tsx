"use client";

import { useState, type FormEvent } from "react";
import { couldNotOpen, popupCode, usePopupCode } from "@/components/popup/lazy-popup";
import { Alert } from "@/components/arc/alert/alert";
import { Button } from "@/components/arc/button/button";
import { Input } from "@/components/arc/input/input";
import { RadioGroup } from "@/components/arc/radio-group/radio-group";
import { ROLE_DESCRIPTIONS, type PaidSeatChange } from "@/lib/member-role-rules";
import styles from "./first-run.module.css";

/** #215: loaded only when a paid seat is confirmed, as Settings → Members does. */
// If it can't load, Lane says so and nobody is added.
const seatDialogCode = popupCode(() => import("@/components/settings/paid-seat-dialog"));

type FirstRunInviteRole = "member" | "viewer";
type Answer = { success?: true; error?: string };

/** Reviewers are Members: only paid seats review (#211). A Viewer reads and changes nothing (#210). A218: the role is
 * named as Lane names it, with its seat; each role's note is the one Settings → Members shows (ROLE_DESCRIPTIONS). */
const ROLE_LABELS: Record<FirstRunInviteRole, string> = { member: "Member · Paid seat", viewer: "Viewer" };
const ROLE_NAMES: Record<FirstRunInviteRole, string> = { member: "a Member", viewer: "a Viewer" };
/** Member, then Viewer, in every workspace (#393). */
const ROLE_OPTIONS = (["member", "viewer"] as const).map((role) => ({
  value: role,
  label: ROLE_LABELS[role],
  description: ROLE_DESCRIPTIONS[role],
}));
const FAILED = "Couldn’t reach Lane. Try again.";

export type FirstRunInviteFormProps = {
  /** #215: while billing is enforced, a Reviewer's paid seat is confirmed first. */
  confirmPaidSeats?: boolean;
  onInvite: (email: string, role: FirstRunInviteRole, confirmedPaidSeat?: boolean) => Promise<Answer>;
};

/**
 * #217: an Admin invites teammates from the first run, as Members (who can review) or Viewers. The invitation goes
 * out through the same Members action as Settings (Lane sends it, A218). A teammate can be picked as a
 * Reviewer once they have joined.
 */
export function FirstRunInviteForm({ confirmPaidSeats = false, onInvite }: FirstRunInviteFormProps) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<FirstRunInviteRole>("member");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ status: string; error: string | null } | null>(null);
  const [seat, setSeat] = useState<{ change: PaidSeatChange; send: () => void } | null>(null);
  const [seatOpen, setSeatOpen] = useState(false);
  const seatDialog = usePopupCode(seatDialogCode, seatOpen, () => couldNotOpen("paid-seat", setSeatOpen));

  async function send(address: string, chosen: FirstRunInviteRole, confirmed: boolean) {
    setBusy(true);
    setResult(null);
    let answer: Answer;
    try {
      answer = await onInvite(address, chosen, confirmed || undefined);
    } catch {
      answer = { error: FAILED };
    }
    setBusy(false);
    if (answer.error || !answer.success) {
      setResult({ status: "", error: answer.error || FAILED });
      return;
    }
    setEmail("");
    setResult({ status: `Invitation sent to ${address} as ${ROLE_NAMES[chosen]}.`, error: null });
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const address = email.trim();
    if (!address) {
      setResult({ status: "", error: "Enter an email address." });
      return;
    }
    const chosen = role;
    if (confirmPaidSeats && chosen === "member") {
      setSeat({
        change: { kind: "invite", email: address, role: "member" },
        send: () => void send(address, chosen, true),
      });
      setSeatOpen(true);
      return;
    }
    void send(address, chosen, false);
  }

  return (
    <form className={styles.invite} onSubmit={submit} noValidate aria-labelledby="first-run-invite-heading">
      <h4 id="first-run-invite-heading">Invite teammates</h4>
      <p>Lane emails them an invitation to this workspace. Once they join, you can pick them as Reviewers.</p>
      <Input
        label="Email address"
        type="email"
        name="email"
        autoComplete="off"
        spellCheck={false}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        disabled={busy}
      />
      <RadioGroup
        label="Invite as"
        name="first-run-invite-role"
        value={role}
        onValueChange={(value) => setRole(value as FirstRunInviteRole)}
        options={ROLE_OPTIONS}
      />
      {result?.error && <Alert role="alert" tone="danger" title={result.error} />}
      <p role="status" className={styles.status}>
        {result?.status ?? ""}
      </p>
      <Button type="submit" variant="secondary" loading={busy} data-seat-return="first-run-invite">
        Send invitation
      </Button>
      {seat && seatDialog && (
        <seatDialog.PaidSeatDialog
          change={seat.change}
          open={seatOpen}
          onOpenChange={setSeatOpen}
          returnTo="first-run-invite"
          onConfirm={() => {
            setSeatOpen(false);
            seat.send();
          }}
        />
      )}
    </form>
  );
}
