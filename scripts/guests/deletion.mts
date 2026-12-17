// #662 (spec #660, "The delete script"): deleting today's Guests and everything they filed. Nikhil runs it by hand,
// once per environment (scripts/guests/delete-guests.mts); what it deletes is scripts/guests/delete-guests.sql.

/** What a run would delete in one workspace. */
export type WorkspaceCounts = Readonly<{
  orgId: string;
  name: string;
  guestMembers: number;
  guestInvitations: number;
  /** Guest submissions, by state. */
  waiting: number;
  takenOn: number;
  released: number;
  closed: number;
  /** Follow-ups of Guest submissions, the whole chain. */
  followUps: number;
  /** Attachment files on those Requests. */
  attachmentFiles: number;
  /** The Guests' personal rows in the workspace. */
  savedViews: number;
  notificationSettings: number;
  firstRunProgress: number;
  subscriptions: number;
  notifications: number;
}>;

export interface GuestDatabase {
  /** What a run would delete, per workspace, for every workspace with something to delete. */
  counts(): Promise<WorkspaceCounts[]>;
  /** The stored path of every attachment file on a Guest submission or a Follow-up of one. */
  attachmentPaths(): Promise<string[]>;
  /** Runs the deletion SQL: one transaction, all or nothing. */
  deleteRows(): Promise<void>;
}
