-- PROTOTYPE (#687), throwaway: the action bar's worst case on top of Copperline (local lane_test_* database only).
-- LAN-22 is Priya's Open Request with a PRD: the bar with the most in it (Edit, Delete, Pick up). Its title runs long,
-- so the scrolled title and the code fight the tools for room.
begin;
update requests set title = 'Trial workspaces stall before connecting a bank feed, so finance teams never see live balances, card spend or the approval rules working on real money'
where title like 'Trial workspaces stall before connecting a b%';
commit;
