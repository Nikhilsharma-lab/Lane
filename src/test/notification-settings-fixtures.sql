-- Applied only to loopback lane_test, immediately before 0064: Where choices saved before Settings → Notifications
-- existed, so the test can check that 0064 keeps each one and gives the Off row Email to return to.
INSERT INTO organizations(id,name,slug) VALUES('org_notification_settings','Notification settings','notification-settings');
INSERT INTO profiles(id,full_name,email) VALUES
 ('settings_emailer','Emailer','emailer@notification-settings.test'),
 ('settings_slacker','Slacker','slacker@notification-settings.test'),
 ('settings_off','Off','off@notification-settings.test');
INSERT INTO delivery_preferences(org_id,user_id,channel,updated_at) VALUES
 ('org_notification_settings','settings_emailer','email','2026-11-01T09:00:00Z'),
 ('org_notification_settings','settings_slacker','slack','2026-11-02T09:00:00Z'),
 ('org_notification_settings','settings_off','off','2026-11-03T09:00:00Z');
