-- Applied only to loopback lane_test, immediately before 0063: Inbox items written before the new kinds existed, so
-- the test can check that 0063 leaves them as they were. One unread comment and one read Concern.
INSERT INTO organizations(id,name,slug) VALUES('org_notification_kinds','Notification kinds','notification-kinds');
INSERT INTO profiles(id,full_name,email) VALUES
 ('kinds_requester','Requester','requester@notification-kinds.test'),
 ('kinds_reviewer','Reviewer','reviewer@notification-kinds.test');
INSERT INTO requests(id,org_id,title,description,created_by,status) VALUES
 ('00000000-0000-4000-8000-000000000631','org_notification_kinds','Kinds','Before 0063','kinds_requester','open');
INSERT INTO notifications(id,user_id,org_id,type,request_id,actor_id,detail,read_at,created_at) VALUES
 ('00000000-0000-4000-8000-000000000632','kinds_requester','org_notification_kinds','comment_added',
  '00000000-0000-4000-8000-000000000631','kinds_reviewer',NULL,NULL,'2026-12-01T09:00:00Z'),
 ('00000000-0000-4000-8000-000000000633','kinds_requester','org_notification_kinds','review_concern',
  '00000000-0000-4000-8000-000000000631','kinds_reviewer','Too risky','2026-12-02T10:00:00Z','2026-12-01T09:30:00Z');
