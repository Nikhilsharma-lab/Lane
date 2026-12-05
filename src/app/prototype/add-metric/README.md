# PROTOTYPE (#495): what should Add metric look like for a beginner?

Throwaway. Never merged. Built on the #492 prototype branch; nothing calls the database (`../metric-picker/library.ts`).

Run: `pnpm dev`, then open http://localhost:3000/prototype/add-metric (no sign-in on this branch).

- `?variant=` A today's two-step guide · B one page, defaults filled in · C fill in the sentence · D start from a Standard metric
- `?host=` request (the metric popup over the New Request form) · settings (Settings → Metrics, "Add metric")
- `?library=` empty (a new workspace, the default) · short (6) · long (46)
- `?role=viewer` can't add metrics, so no Standard metrics and no Add row
- `?examples=` words · icon (step-1 examples with Lucide's ArrowRight instead of a typed "→"; B only)

Every variant shares the popup's list: the workspace's metrics, then the seven Standard metrics (#494), then
"Add 'X'". Picking a Standard metric asks its one question (`standards.ts` holds the wording). Type a name that
isn't in the library (e.g. "Refunds per week") to reach the Add view. A name the library already has offers that
metric ("Your team already measures this") instead of an error.
