# PROTOTYPE (#555): how does a Follow-up Request sit under its Original Request on the Requests list?

Throwaway. Never merged. Nothing calls the database; the rows are in memory (`rows.ts`).

Run: `pnpm dev`, then open http://localhost:3000/prototype/follow-up-nesting (no sign-in on this branch).

- `?variant=`
  - A: under the Original Request only
  - B: in both places
  - C: in its own group, with a marker
  - D: nest only when the list isn't grouped by status
- `?grouping=` status · none · project
- `?fold=` open · closed (whether an Original Request's follow-ups start shown)
- `?chain=` indent (each level steps in) · flat (every follow-up one step in, however deep)
- `?hidden=1` a filter hides LAN-12 and LAN-8, so their follow-ups have no visible original

The bar at the bottom switches all of them; ← → cycle variants.
Right-click a Measuring or Closed row for "Create follow-up Request". The new row lands where the variant puts it, highlighted, with a toast.
A follow-up copies its original's title (`requestContent` in `outcome-actions.ts`), so a new one reads exactly like its original.
