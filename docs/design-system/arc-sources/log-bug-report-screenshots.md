# Change log: Bug report screenshots

Part of the [Arc source ledger](../arc-sources.md). Spec #631's Report a bug, from #638 on.

### Spec #631: Arc's `file-upload` in the Report a bug popup (#638, 2026-12-15)

Installed through the shadcn CLI as registry transport, after reading the component through Arc's MCP
(`get_component file-upload`, `get_install_command`): `pnpm dlx shadcn@latest add @uiarc/file-upload`. It is free. The
CLI offered to overwrite `src/components/arc/motion-tokens.ts` and `src/components/arc/lib/motion-tokens.ts`; both were
declined, so Lane's adapted motion tokens stand. Upstream hashes are those of the install.

Lane uses it without `onUpload`, as Arc documents ("without onUpload files are only listed and validated"): it lists
the images and says which are refused, and nothing uploads until Send. Its props are used as documented (`label`,
`description`, `accept`, `maxSize`, `disabled`, `value`, `onChange`).

- `src/components/arc/file-upload/file-upload.tsx` (local SHA-256 `10dbc9a3ab4419fc375ef4bcdc8939f81d586a7d220039f35bf816fffd196621`): `motion.*` becomes `m.*`
  (Build 3, `LazyMotion` strict, where `motion.*` throws). Numeric Lucide sizes become `data-icon-size` roles (the
  file icon `md`, the drop target's cloud `xl`, retry and remove `sm`, 15px becoming 14px), and the drawn check gets
  `data-ui-icon` with `sm`. The upload bar's two delays (0.24s and 0.08s) read `motionTokens.duration.standard` and
  `motionTokens.stagger.line`; Lane never shows the bar, since it passes no `onUpload`. A failed upload's status line
  says "couldn’t be uploaded." (Lane's copy check: "Couldn’t", not "Could not"). No prop, behaviour or reduced-motion
  branch changes.
- `src/components/arc/file-upload/file-upload.module.css` (local SHA-256 `7ec7111358c3a6f4b64ed9816ad9ad341f6804227a4894696f247b89e71e8a6e`): every length reads the
  theme (`--space-*` steps and `calc(var(--space-1) * n)` for upstream's in-between values, `--border-width`,
  `--control-height-sm`, `--radius-pill`, `--weight-medium`, `--lane-opacity-disabled`), the same sizes as upstream
  but 4ch, which becomes `calc(var(--space-1) * 7)`. The hidden file input shares the `.srOnly` rule, so its 1px clip is
  the one the theme contract allows for screen-reader-only text.

**Lane's additions, outside Arc's source** (`src/components/bug-report/report-bug-popup.tsx`):

- **Lane's refusal words.** The popup owns the list (`value` and `onChange`) and writes Lane's reason on each item
  in place of Arc's, the words approved on PR #642: "Only PNG, JPG or WebP images.", "Larger than 10 MB." and "Only
  3 images per report." Arc has no count limit, so the first three images Lane takes go, and any after them are
  refused; the list is read again on every change, so removing one lets the next go. A screen-reader line beside
  Arc's own status announces each refusal with its reason ("loop.gif: Only PNG, JPG or WebP images."), since Arc's
  says only "1 file needs attention."
- **Paste into the note.** An image pasted into "What went wrong?" joins the list as if picked, and the live line
  says it was added. A clipboard that also holds text pastes its text too.
- **Drop anywhere in the popup.** A file dropped on the popup but off Arc's drop target joins the list too, so an
  image dropped on the note isn't opened by the browser in place of Lane. Arc's own drop is left to Arc.
