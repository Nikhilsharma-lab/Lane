-- PROTOTYPE (#689), throwaway: the side panel's worst content, on top of #688's (local lane_test_* database only).
-- #688's file already gives LAN-3 (Closed) five follow-ups, one of them Hannah's own, so Other Requests doubles it (P1).
begin;

-- LAN-23 carries every label, one of them two words, so the Labels value wraps.
update requests r set label_keys = coalesce(r.label_keys, '{}') || array(
  select l.id::text from workspace_labels l where l.org_id = r.org_id order by l.created_at, l.name)
from organizations o
where o.id = r.org_id and o.slug = 'copperline-demo' and r.request_number = 23;

-- A follow-up of LAN-3's first new follow-up, so one Request has both a parent and a follow-up of its own.
insert into requests (org_id, title, description, created_by, follow_up_of, status, classification, created_at, updated_at)
select r.org_id, 'Let each AP team pick who gets the reminder, with the shared inbox as the fallback',
       'Teams that named a person in the pilot paid 2 days sooner on average. The shared inbox stays as the fallback when no one is named.',
       p.id, r.id, 'open', 'problem', now() - interval '4 days', now() - interval '4 days'
from requests r join organizations o on o.id = r.org_id
join profiles p on p.email = 'daniel.okafor@copperline.example'
where o.slug = 'copperline-demo' and r.title = 'Reminders go to the shared AP inbox, not to a person';

commit;
