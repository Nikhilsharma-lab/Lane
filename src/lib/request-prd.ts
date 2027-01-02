import { goalCardOf } from "./goal-cards";
import { formatRequestCode } from "./request-code";
import type { PickupBlock } from "./request-pickup";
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
/** The PRD button once one is set, and the icon button on its row that takes it away without the popover. */
export const PRD_CHANGE = "Change PRD or brief";
export const PRD_REMOVE = "Remove PRD or brief";
export const PRD_LOCKED = "The PRD or brief can only change while the Request is Open.";
/** #534: the list badge on an Open, measured Request without a PRD, and why pickup refuses it. */
export const NEEDS_PRD = "Needs a PRD or brief";
export const PRD_REQUIRED: PickupBlock = { code: "prd", reason: "Add a PRD or brief before pickup." };

/** The PRD as a file (#533): the Request page names it, and it downloads through the attachments' signed path. */
export type PrdFile = { id: string; fileName: string; sizeBytes: number };

/**
 * A Follow-up's immediate parent, when it has a PRD (#535, decided on #515): its code for "Use ‹code›’s PRD" (#719),
 * its title for "Same as ‹title›’s PRD", and its PRD to compare with. Iterations have no parent here.
 */
export type ParentPrd = {
  id: string;
  requestNumber: number;
  title: string;
  prdUrl: string | null;
  file: Pick<PrdFile, "fileName" | "sizeBytes"> | null;
};

/** The reuse offer, by the Original Request's code so it fits on one line (#719, spec #715): "Use LAN-3’s PRD". */
export const originalPrdOffer = (requestNumber: number) => `Use ${formatRequestCode(requestNumber)}’s PRD`;
export const PRD_ALREADY_SET = "This Request already has a PRD or brief.";
export const PARENT_HAS_NO_PRD = "The Request this follows up has no PRD or brief to use.";

/**
 * Whether a Request's PRD is its parent's (#535): the same link, or a file with the same name and size. Worked out
 * whenever the page loads and never stored, so it holds however the PRD got there and goes once it is replaced.
 */
export function sameAsParentPrd(
  prd: { prdUrl: string | null; file: Pick<PrdFile, "fileName" | "sizeBytes"> | null },
  parent: ParentPrd | null | undefined,
): boolean {
  if (!parent) return false;
  if (prd.prdUrl) return prd.prdUrl === parent.prdUrl;
  const [mine, theirs] = [prd.file, parent.file];
  return Boolean(mine && theirs && mine.fileName === theirs.fileName && mine.sizeBytes === theirs.sizeBytes);
}

/** Whether a Request has a PRD: a link or a file. */
export function hasPrd(request: { prdUrl?: string | null; prdAttachmentId?: string | null }): boolean {
  return Boolean(request.prdUrl || request.prdAttachmentId);
}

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
