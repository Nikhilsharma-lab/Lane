# PROTOTYPE (#505): how does the metric popup behave on a phone?

Throwaway. Never merged. Built on the #495 prototype branch; nothing calls the database (`../metric-picker/library.ts`).

Run: `pnpm dev`, then open http://localhost:3000/prototype/metric-popup-phone under 640px wide (device mode at 390 × 844),
or on a phone on the same Wi-Fi at `http://<this Mac's address>:3000/prototype/metric-popup-phone` (this branch's
`next.config.ts` allows `192.168.*.*` for that). The New Request
form opens by itself, as Lane's popup: the bottom sheet a phone gets.

- `?variant=` A the #492/#495 popup unchanged (a second sheet as tall as what it holds) · B a second sheet, one height ·
  C inside the form's own sheet, with a Back button · D a second sheet with the search at the bottom
- `?keyboard=` sim (a 336px stand-in whenever a popup's text field has focus; taps pass through it) · real (the
  device's own keyboard, read from the visual viewport). A touch screen starts on real.
- `?opens=` keyboard (the cursor goes to the search) · list (the list shows; tap the search to type). Not A.
- `?actions=` pinned (Add's Cancel and Add metric stay on top of the keyboard) · end (at the end of the form). Not A.
- `?library=` long (46) · short (6) · empty, and `?role=viewer`

The bar sits at the top, clear of the sheets and the keyboard; "Options" holds the rest and shows the keyboard's
inset. Type "Refunds per week" to reach Add; type "conv" to see a Standard metric.
