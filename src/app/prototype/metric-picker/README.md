# PROTOTYPE (#492): should the metric picker open as a popup over the Request form?

Throwaway. Never merged. Nothing calls the database; the Metrics library is in memory (`library.ts`).

Run: `pnpm dev`, then open http://localhost:3000/prototype/metric-picker (no sign-in on this branch).

- `?variant=` A today's dropdown · B popup over the form · C inline list in the form · D side panel over the form
- `?library=` long (46) · short (6) · empty
- `?role=viewer` can't add metrics (Guest or Viewer)
- `?add=` replace · stack (variant B only: does "Add" replace the popup's list, or open a second popup?)

The bar at the bottom switches all of them; ← → cycle variants. The panel at the top right shows what's picked.
Type a name that isn't in the library (e.g. "Refunds per week") to reach "Add".
