import postgres from "postgres";
import { requireTestDatabase } from "@/test/test-database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Migration 0064 (#624, spec #620): `delivery_preferences` learns the rest of Settings → Notifications. Choices saved
 * before it (src/test/notification-settings-fixtures.sql) keep their Where; an Off row returns to Email; All activity
 * and both "since" times stay empty, which means the defaults (All activity off for everyone, #666; since joining).
 */
const ORG = "org_notification_settings";
let sql: ReturnType<typeof postgres>;

beforeAll(async () => {
  requireTestDatabase(process.env.DATABASE_URL);
  sql = postgres(process.env.DATABASE_URL!, { max: 1, onnotice: () => {} });
});
afterAll(async () => {
  await sql.end();
});

const untouched = { all_activity: null, notifications_on_since: null, all_activity_on_since: null };

describe("migration 0064", () => {
  it("keeps each saved Where, and gives an Off row Email to return to", async () => {
    expect(
      await sql`
        select user_id, channel, return_channel, all_activity, notifications_on_since, all_activity_on_since, updated_at
        from delivery_preferences where org_id = ${ORG} order by user_id`,
    ).toEqual([
      {
        user_id: "settings_emailer",
        channel: "email",
        return_channel: "email",
        ...untouched,
        updated_at: new Date("2026-11-01T09:00:00Z"),
      },
      {
        user_id: "settings_off",
        channel: "off",
        return_channel: "email",
        ...untouched,
        updated_at: new Date("2026-11-03T09:00:00Z"),
      },
      {
        user_id: "settings_slacker",
        channel: "slack",
        return_channel: "slack",
        ...untouched,
        updated_at: new Date("2026-11-02T09:00:00Z"),
      },
    ]);
  });

  it("returns only to Email or Slack DM, never to Off", async () => {
    await sql`insert into profiles(id,full_name,email) values ('settings_refused','Refused','refused@notification-settings.test')`;
    try {
      await expect(
        sql`insert into delivery_preferences(org_id,user_id,channel,return_channel) values (${ORG},'settings_refused','off','off')`,
      ).rejects.toThrow(/delivery_preferences_return_channel_check/);
    } finally {
      await sql`delete from profiles where id = 'settings_refused'`;
    }
  });
});
