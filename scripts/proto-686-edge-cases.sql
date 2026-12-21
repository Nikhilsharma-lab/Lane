-- PROTOTYPE (#686), throwaway: the audit's worst cases on top of Copperline (local lane_test_* database only).
-- A 170-character title on LAN-11, three more follow-ups of LAN-3 (LAN-26 to LAN-28) and an empty Project with a long name.
begin;
update requests set title = 'New admins don''t know who else to invite, so the workspace stays a one-person trial and the finance team never sees approvals, cards or the reports'
where title = 'New admins don''t know who else to invite';

with c as (select org_id, follow_up_of from requests where title like 'Late payments are waiting on approvers%'),
-- Lane numbers them itself, in this order.
names(n, t) as (values
  (26, 'Approvers ignore the second reminder as much as the first'),
  (27, 'Suppliers chase AP by phone when an invoice sits with an approver'),
  (28, 'The overdue invoices view hides who an invoice is waiting on'))
insert into requests (org_id, title, description, status, created_by, created_at, updated_at, project_id, request_type,
  priority, label_keys, follow_up_of)
select r.org_id, names.t, r.description, 'open', r.created_by, now() - (names.n - 25) * interval '1 day', now(), r.project_id,
  r.request_type, r.priority, r.label_keys, r.follow_up_of
from requests r, names
where r.title like 'Late payments are waiting on approvers%';

insert into projects (org_id, name, created_by)
select org_id, 'Accounts payable automation for multi-entity groups (2027 planning)', created_by
from requests where title like 'Late payments are waiting on approvers%';
commit;
