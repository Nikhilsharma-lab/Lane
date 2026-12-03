import { settle, type AuthAnswer } from "@/lib/auth-answer";
import * as auth from "@/lib/auth-client";
import { authErrorCopy, forCode, type AuthErrorCode } from "@/lib/auth-error-copy";
import type { WorkspacePermission } from "@/lib/auth-guard";
import { HOME } from "@/lib/auth-return-address";
import { createExternalStore } from "@/lib/external-store";
import { signInPage, signUpPage } from "./auth-addresses";

/**
 * Where the invitation stands, as `/invite/[id]` reads it: Better Auth's `rejected` is declined and
 * `canceled` cancelled, and a pending invitation past its expiry is expired (#376 Q3: the view decides from the
 * status, and shows the expiry date only).
 */
export type InvitationStatus = "pending" | "accepted" | "declined" | "cancelled" | "expired";

export type Invitation = {
  id: string;
  workspace: string;
  /** The inviter's name. */
  inviter: string;
  /** The email it was sent to. */
  email: string;
  role: WorkspacePermission;
  /** ISO time it stops working; shown, never used to decide. */
  expiresAt: string;
  status: InvitationStatus;
};

/**
 * Who is looking: signed out with or without a Lane account for the invited email, or signed in with an email.
 * `member`: they're in the invitation's workspace.
 */
export type InvitationViewer =
  | { signedIn: false; hasAccount: boolean }
  | { signedIn: true; email: string; member: boolean };

/**
 * #346's invitation states, plus `closed`: an accept or decline refused because the invitation is no longer open, and
 * `accepted`: one already accepted, for anyone Lane doesn't know to be in its workspace.
 */
export type InvitationScreen =
  | "sign-in"
  | "create-account"
  | "accept"
  | "someone-else"
  | "expired"
  | "already-accepted"
  | "accepted"
  | "cancelled"
  | "closed"
  | "full"
  | "joined";

/** What the box beside the actions offers with its line: the code path, for an email that isn't confirmed. */
export type InvitationOffer = "code" | null;
export type InvitationPending = "accept" | "decline" | "sign-out" | "open" | null;

export type InvitationState = {
  screen: InvitationScreen;
  alert: { message: string; offer: InvitationOffer } | null;
  pending: InvitationPending;
};

type Options = {
  invitation: Invitation;
  viewer: InvitationViewer;
  /** Switches to the invitation's workspace, for Open <workspace>. */
  openWorkspace: () => Promise<AuthAnswer>;
  navigate: (path: string) => void;
  /** Called once the person has joined; it sends them to the role step or home. */
  onJoined: () => void;
};

/**
 * Refusals that move the page to another state: the invitation can't be accepted at all, or (Open <workspace>) the
 * person isn't in its workspace any more.
 */
const SCREEN_OF: Partial<Record<AuthErrorCode, InvitationScreen>> = {
  ORGANIZATION_MEMBERSHIP_LIMIT_REACHED: "full",
  INVITATION_NOT_FOUND: "closed",
  USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION: "accepted",
};
const OFFER_OF: Partial<Record<AuthErrorCode, InvitationOffer>> = {
  EMAIL_VERIFICATION_REQUIRED_BEFORE_ACCEPTING_OR_REJECTING_INVITATION: "code",
};

/** The invitation page, where sign-in and sign-up come back to. */
export const invitationAddress = (id: string) => `/invite/${encodeURIComponent(id)}`;

const sameEmail = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function firstScreen({ status, email }: Invitation, viewer: InvitationViewer): InvitationScreen {
  if (status === "expired") return "expired";
  if (status === "accepted") return viewer.signedIn && viewer.member ? "already-accepted" : "accepted";
  if (status === "cancelled" || status === "declined") return "cancelled";
  if (!viewer.signedIn) return viewer.hasAccount ? "sign-in" : "create-account";
  return sameEmail(viewer.email, email) ? "accept" : "someone-else";
}

/**
 * #379: the invitation page's state, made once per mount. Accept, Decline and the switch to the invited email go
 * through Lane's browser auth client; every refusal reads `authErrorCopy`.
 */
export function createInvitationFlow({ invitation, viewer, openWorkspace, navigate, onJoined }: Options) {
  const store = createExternalStore<InvitationState>({
    screen: firstScreen(invitation, viewer),
    alert: null,
    pending: null,
  });
  const set = (next: Partial<InvitationState>) => store.set({ ...store.get(), ...next });
  const signInHere = signInPage(invitation.email, invitationAddress(invitation.id));
  const signUpHere = signUpPage(invitation.email, invitationAddress(invitation.id));

  function refuse(code: string | undefined) {
    const screen = forCode(SCREEN_OF, code);
    set(
      screen
        ? { screen, alert: null }
        : { alert: { message: authErrorCopy(code), offer: forCode(OFFER_OF, code) ?? null } },
    );
  }

  /** Runs one call at a time; a press while one is answering does nothing. */
  async function run(pending: Exclude<InvitationPending, null>, call: () => Promise<void>) {
    if (store.get().pending || store.get().screen === "joined") return;
    set({ pending });
    try {
      await call();
    } finally {
      set({ pending: null });
    }
  }

  function signOutThenGo(path: string) {
    return run("sign-out", async () => {
      const answer = await auth.signOut();
      if (answer.ok) navigate(path);
      else refuse(answer.code);
    });
  }

  return {
    invitation,
    snapshot: store.get,
    subscribe: store.subscribe,
    /** Accept and join, and Try again from the full state. */
    accept: () =>
      run("accept", async () => {
        const answer = await auth.acceptInvitation(invitation.id);
        if (!answer.ok) return refuse(answer.code);
        set({ screen: "joined", alert: null });
        onJoined();
      }),
    decline: () =>
      run("decline", async () => {
        const answer = await auth.declineInvitation(invitation.id);
        if (answer.ok) set({ screen: "cancelled", alert: null });
        else refuse(answer.code);
      }),
    /** "Sign out and sign in as <email>": signs out, then goes to sign-in with the invited email, which comes back here. */
    signInAsInvited: () => signOutThenGo(signInHere),
    /**
     * The code path for an email that isn't confirmed: signs out, then opens sign-in at the code request with the
     * invited email. Signing in with the code confirms it, and comes back here.
     */
    confirmWithCode: () =>
      signOutThenGo(signInPage(invitation.email, invitationAddress(invitation.id), "code-request")),
    /** Sign in to accept, and I already have an account. */
    signIn: () => navigate(signInHere),
    createAccount: () => navigate(signUpHere),
    /** "Stay signed in as <email>" and Go to Lane: Lane's home, which opens the last workspace used. */
    goToLane: () => navigate(HOME),
    /**
     * Open <workspace>, from an invitation already accepted: that workspace itself (#376 story 52), then home. Signed
     * out, sign-in comes first, with the invited email, and comes back here (#392).
     */
    async openWorkspace() {
      if (!viewer.signedIn) return navigate(signInHere);
      await run("open", async () => {
        const answer = await settle(openWorkspace);
        if (answer.ok) navigate(HOME);
        else refuse(answer.code);
      });
    },
  };
}

export type InvitationFlow = ReturnType<typeof createInvitationFlow>;
