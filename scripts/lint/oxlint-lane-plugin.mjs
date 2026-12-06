// Wraps ESLint's own no-restricted-syntax so oxlint can run it as a JS plugin (oxlint.config.mts's syntax fences).
// oxlint's JS plugins are alpha and not subject to semver: if a pinned oxlint upgrade breaks this, the fallback is
// ESLint in CI for the syntax fences (S1–S4) only (#430).
import { builtinRules } from "eslint/use-at-your-own-risk";
const lane = { meta: { name: "lane" }, rules: { "no-restricted-syntax": builtinRules.get("no-restricted-syntax") } };
export default lane;
