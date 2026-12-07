import { goalCardOf } from "./goal-cards";
import type { PickupBlock } from "./guest-submission";
import type { ExpectedImpactDraft } from "./request-impact";

/**
 * A Request's PRD ("PRD or brief", #532; decided on #496 and #497): one link or one file the work starts from. It is
 * optional while writing, needed before a measured Request is picked up (#534), and fixed from pickup. Lane only
 * checks that one exists; it never reads or judges it. Client-safe: the form, the Request page and the actions share
 * these. The link's rule is `httpsLinkSchema` (request-schema.ts), the Related link's.
 */
export const PRD_LABEL = "PRD or brief";
export const PRD_HINT = "Needed before this can be picked up. A file or a link.";
export const PRD_NEEDED = "Needed before this can be picked up.";
export const PRD_ADD = "Add PRD or brief";
export const PRD_LOCKED = "The PRD or brief can only change while the Request is Open.";
/** #534: the list badge on an Open, measured Request without a PRD, and why pickup refuses it. */
export const NEEDS_PRD = "Needs a PRD or brief";
export const PRD_REQUIRED: PickupBlock = { code: "prd", reason: "This Request requires a PRD or brief." };

/** The PRD as a file (#533): the Request page names it, and it downloads through the attachments' signed path. */
export type PrdFile = { id: string; fileName: string; sizeBytes: number };

/** Whether a goal needs a PRD: a Metric or a Pass/fail check, saved or still a draft. No measurable impact doesn't. */
export function goalNeedsPrd(goal: ExpectedImpactDraft | null | undefined): boolean {
  const card = goalCardOf(goal);
  return card === "metric" || card === "check";
}

/** The link's domain, shown beside it ("docs.google.com"), or null for a value that isn't an https link. */
export function prdDomain(link: string | null | undefined): string | null {
  if (!link) return null;
  try {
    const url = new URL(link);
    return url.protocol === "https:" ? url.hostname.replace(/^www\./, "") : null;
  } catch {
    return null;
  }
}
