-- Applied only to loopback lane_test, immediately before 0062: Requests that already have people on them, so the test
-- can check who 0062 subscribes. One workspace, five Requests:
--  - Plain: filed by the creator, picked up by the picker, two Reviewers (one has since left the workspace), and
--    comments by a commenter, by the creator, and by someone who has since become a Viewer.
--  - Handed over: filed by the old Requester, who handed it to the new one.
--  - Guest, taken on: a Guest submission a Member took on.
--  - Guest, waiting: a Guest submission nobody has taken on yet.
--  - Reviewer removed: one Reviewer still on it, another taken off it.
INSERT INTO organizations(id,name,slug) VALUES('org_subscriptions_backfill','Subscriptions backfill','subscriptions-backfill');
INSERT INTO profiles(id,full_name,email) VALUES
 ('subs_creator','Creator','creator@subs-backfill.test'),
 ('subs_picker','Picker','picker@subs-backfill.test'),
 ('subs_reviewer','Reviewer','reviewer@subs-backfill.test'),
 ('subs_departed_reviewer','Departed Reviewer','departed@subs-backfill.test'),
 ('subs_removed_reviewer','Removed Reviewer','removed@subs-backfill.test'),
 ('subs_commenter','Commenter','commenter@subs-backfill.test'),
 ('subs_now_viewer','Now a Viewer','viewer@subs-backfill.test'),
 ('subs_bystander','Bystander','bystander@subs-backfill.test'),
 ('subs_old_requester','Old Requester','old@subs-backfill.test'),
 ('subs_new_requester','New Requester','new@subs-backfill.test'),
 ('subs_guest','Guest','guest@subs-backfill.test'),
 ('subs_taker','Taker','taker@subs-backfill.test');
INSERT INTO member(id,organization_id,user_id,role,created_at) VALUES
 ('subs_m1','org_subscriptions_backfill','subs_creator','member',now()),
 ('subs_m2','org_subscriptions_backfill','subs_picker','member',now()),
 ('subs_m3','org_subscriptions_backfill','subs_reviewer','admin',now()),
 ('subs_m4','org_subscriptions_backfill','subs_removed_reviewer','member',now()),
 ('subs_m5','org_subscriptions_backfill','subs_commenter','member',now()),
 ('subs_m6','org_subscriptions_backfill','subs_now_viewer','viewer',now()),
 ('subs_m7','org_subscriptions_backfill','subs_bystander','member',now()),
 ('subs_m8','org_subscriptions_backfill','subs_old_requester','member',now()),
 ('subs_m9','org_subscriptions_backfill','subs_new_requester','member',now()),
 ('subs_m10','org_subscriptions_backfill','subs_guest','guest',now()),
 ('subs_m11','org_subscriptions_backfill','subs_taker','member',now());

INSERT INTO requests(id,org_id,title,description,created_by,status,assigned_to,guest_submission,taken_on_by,taken_on_at,release_state) VALUES
 ('00000000-0000-4000-8000-000000000621','org_subscriptions_backfill','Plain','Fixture','subs_creator','in_progress','subs_picker',false,null,null,null),
 ('00000000-0000-4000-8000-000000000622','org_subscriptions_backfill','Handed over','Fixture','subs_old_requester','in_progress',null,false,null,null,
  jsonb_build_object('version',1,'ownerId','subs_new_requester','release',null,'history',jsonb_build_array(jsonb_build_object(
   'operationId','00000000-0000-4000-8000-0000000006a1','fingerprint',repeat('a',64),'actorId','subs_reviewer',
   'at','2026-12-01T00:00:00Z','input',jsonb_build_object('kind','transfer','recipientId','subs_new_requester'),
   'previousRelease',null,'release',null,'previousOwnerId','subs_old_requester','ownerId','subs_new_requester','revision',1)))),
 ('00000000-0000-4000-8000-000000000623','org_subscriptions_backfill','Guest, taken on','Fixture','subs_guest','open',null,true,'subs_taker','2026-12-01T00:00:00Z',null),
 ('00000000-0000-4000-8000-000000000624','org_subscriptions_backfill','Guest, waiting','Fixture','subs_guest','open',null,true,null,null,null),
 ('00000000-0000-4000-8000-000000000625','org_subscriptions_backfill','Reviewer removed','Fixture','subs_creator','open',null,false,null,null,null);

INSERT INTO request_agreements(request_id,org_id,reviewers) VALUES
 ('00000000-0000-4000-8000-000000000621','org_subscriptions_backfill',jsonb_build_array(
  jsonb_build_object('id','00000000-0000-4000-8000-0000000006b1','nominee',jsonb_build_object('kind','member','userId','subs_reviewer'),
   'displayNameAtSelection','Reviewer','addedBy','subs_creator','note','','decision',null),
  jsonb_build_object('id','00000000-0000-4000-8000-0000000006b2','nominee',jsonb_build_object('kind','member','userId','subs_departed_reviewer'),
   'displayNameAtSelection','Departed Reviewer','addedBy','subs_creator','note','','decision',null))),
 ('00000000-0000-4000-8000-000000000625','org_subscriptions_backfill',jsonb_build_array(
  jsonb_build_object('id','00000000-0000-4000-8000-0000000006b3','nominee',jsonb_build_object('kind','member','userId','subs_reviewer'),
   'displayNameAtSelection','Reviewer','addedBy','subs_creator','note','','decision',null)));
-- The removed Reviewer was asked, then taken off: they are in the log only, no longer on the Request.
INSERT INTO request_agreement_events(org_id,request_id,revision,operation_id,actor_id,kind,payload) VALUES
 ('org_subscriptions_backfill','00000000-0000-4000-8000-000000000625',1,'00000000-0000-4000-8000-0000000006c1','subs_creator','reviewer_removed',
  jsonb_build_object('version',1,'fingerprint',repeat('b',64),'input',jsonb_build_object('reviewerId','00000000-0000-4000-8000-0000000006b4'),
   'result',jsonb_build_object('success',true,'revision',1)));

INSERT INTO comments(request_id,author_id,body) VALUES
 ('00000000-0000-4000-8000-000000000621','subs_commenter','First'),
 ('00000000-0000-4000-8000-000000000621','subs_commenter','Second'),
 ('00000000-0000-4000-8000-000000000621','subs_creator','Reply'),
 ('00000000-0000-4000-8000-000000000621','subs_now_viewer','Before I became a Viewer'),
 ('00000000-0000-4000-8000-000000000623','subs_guest','My own submission');
