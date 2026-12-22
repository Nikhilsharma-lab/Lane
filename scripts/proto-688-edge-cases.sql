-- PROTOTYPE (#688), throwaway: the reading column's worst content on top of Copperline (local lane_test_* database only).
-- The seed already holds the other states the walk visits: LAN-21 Open and blocked on its PRD, LAN-11 In progress,
-- LAN-5 Measuring with its due date ahead, LAN-3 Closed with a measured result and what the team learned.
begin;

-- LAN-22, Priya's Open Request with a PRD and no comments: its title runs long (kept from #687).
update requests set title = 'Trial workspaces stall before connecting a bank feed, so finance teams never see live balances, card spend or the approval rules working on real money'
where title like 'Trial workspaces stall before connecting a b%';

-- LAN-23 (Hannah's, Mei assigned, filed three days ago): a long thread from most of the workspace, one comment of
-- several paragraphs with a link, and one word of 100 characters that nothing can wrap.
with r as (
  select r.id, r.created_at from requests r join organizations o on o.id = r.org_id
  where o.slug = 'copperline-demo' and r.request_number = 23
), c(who, hours, body) as (values
  ('priya.raman', 4, 'Before we design anything: do we know how many approvers have the digest filtered, or is that from interviews?'),
  ('hannah.weiss', 5, 'Interviews, 9 of 12. Lucas can pull the real number from the email provider.'),
  ('lucas.ferreira', 20, 'Open rate on the digest is 11% over the last 90 days. Of the approvers who never open it, about two thirds have a filter rule that skips the inbox (we see the "archived without reading" event).'),
  ('mei.tanaka', 26, 'Thanks. That settles it for me: the digest is not the channel. Sketching an in-app waiting count on the approver''s home and a same-day email per invoice, sent only when nothing has been decided by end of day.'),
  ('daniel.okafor', 27, 'If it''s one email per invoice, approvers with 30 waiting get 30 emails. Can we batch by approver after the first one?'),
  ('mei.tanaka', 28, 'Yes: the first one goes out alone, then one summary at 4pm local time with everything still waiting.'),
  ('ana.lima', 29, 'Error from the staging run of the reminder job, in case it rings a bell for anyone: ' || left(encode(sha512('lan-23-reminder-trace'), 'hex'), 100)),
  ('lucas.ferreira', 30, 'That''s the queue rejecting a payload over 256 KB. The summary email inlined every invoice''s PDF preview. Fixing it to send links instead.'),
  ('omar.haddad', 44, 'From the sales side: two of the enterprise prospects asked about exactly this on their last call. They want to see who is sitting on what.'),
  ('hannah.weiss', 46, E'Pulling the thread together before Mei goes further, since this has grown.\n\nWhat we know: 38% of invoices still wait more than 3 days for a decision. The daily digest reaches almost nobody: an 11% open rate, and most approvers who skip it have a filter rule doing it for them. In interviews, 9 of 12 approvers said they would act the same day if they knew something was waiting on them specifically, not on "the team".\n\nWhat we''re doing: an in-app count of what''s waiting on you, on the home screen and in the sidebar, plus one email per invoice when nothing has been decided by the end of the day, then a single 4pm summary for the rest. No Slack in this round; we''ll look at it once we see what email and in-app do on their own.\n\nWhat we''re not doing: escalating to the approver''s manager. Sofia raised it last quarter and finance teams were split, so it stays out until someone asks again with a real case.\n\nHow we''ll know: the waiting share on the approvals dashboard (https://copperline.example/reports/approvals/waiting-over-3-days?window=30&group=approver), from 38% towards 25%, with billing tickets held under 50 a week.\n\nShout if any of that is wrong. Otherwise Mei, it''s yours.'),
  ('sofia.marin', 50, 'Agree with leaving escalation out. Our controllers would turn it off on day one.'),
  ('mei.tanaka', 52, 'Picking this up tomorrow morning. Figma link goes in the PRD once the first pass is ready.')
)
insert into comments (request_id, author_id, body, created_at)
select r.id, p.id, c.body, least(r.created_at + make_interval(hours => c.hours), now() - interval '1 minute')
from r, c join profiles p on p.email = c.who || '@copperline.example';

-- LAN-26 to LAN-29: four more follow-ups of LAN-3 (Closed, short of its goal), so its follow-ups list runs long.
-- Open, with no goal yet: the state a follow-up is filed in.
with parent as (
  select r.id, r.org_id from requests r join organizations o on o.id = r.org_id
  where o.slug = 'copperline-demo' and r.request_number = 3
), f(n, who, days, title, description) as (values
  (1, 'mei.tanaka', 20, 'Reminders go to the shared AP inbox, not to a person', 'Most AP teams read the shared inbox once a day. A reminder three days before the due date often arrives after the payment run has already gone.'),
  (2, 'sofia.marin', 18, 'Suppliers can''t see whether an invoice is approved yet', 'Suppliers chase our customers by phone because the invoice page says "Sent" until it''s paid. They can''t tell "waiting on approval" from "approved, waiting on the payment run".'),
  (3, 'ana.lima', 14, 'The reminder sequence ignores the customer''s payment run days', 'Many customers pay on fixed days (Tuesdays, the 15th). A reminder that lands the day after the run is ignored by design.'),
  (4, 'hannah.weiss', 9, 'Late payment reasons aren''t recorded anywhere', 'When an invoice is paid late we don''t know why: approval, missing PO, wrong bank details. Without a reason we keep guessing which reminder to fix next.')
)
insert into requests (org_id, title, description, created_by, follow_up_of, status, classification, created_at, updated_at)
select parent.org_id, f.title, f.description, p.id, parent.id, 'open', 'problem',
       now() - make_interval(days => f.days), now() - make_interval(days => f.days)
from parent, f join profiles p on p.email = f.who || '@copperline.example'
order by f.n;

commit;
