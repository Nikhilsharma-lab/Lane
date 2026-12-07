import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { requests } from "./requests";
import { organizations, profiles } from "./users";

export const requestAttachments = pgTable(
  "request_attachments",
  {
    id: uuid("id").primaryKey(),
    orgId: text("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    requestId: uuid("request_id")
      .notNull()
      .references(() => requests.id, { onDelete: "cascade" }),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => profiles.id),
    storagePath: text("storage_path").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    uploadedAt: timestamp("uploaded_at", { withTimezone: true }),
    uploadExpiresAt: timestamp("upload_expires_at", { withTimezone: true }),
    discardedAt: timestamp("discarded_at", { withTimezone: true }),
    uploadBlockedAt: timestamp("upload_blocked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("request_attachments_storage_path_unique").on(table.storagePath),
    // What requests_prd_attachment_fk (prd_attachment_id, id) references, so a PRD file is its own Request's (0057).
    unique("request_attachments_id_request_unique").on(table.id, table.requestId),
    index("request_attachments_request_id_idx").on(table.requestId),
    index("request_attachments_org_id_idx").on(table.orgId),
    check("request_attachments_size_check", sql`${table.sizeBytes} > 0 AND ${table.sizeBytes} <= 10485760`),
    check(
      "request_attachments_discard_state_check",
      sql`(${table.discardedAt} IS NULL OR ${table.uploadedAt} IS NULL) AND (${table.uploadBlockedAt} IS NULL OR ${table.discardedAt} IS NOT NULL)`,
    ),
  ],
);

export type RequestAttachment = typeof requestAttachments.$inferSelect;
export type NewRequestAttachment = typeof requestAttachments.$inferInsert;
