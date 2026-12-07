import type { UnfinishedUploads } from "@/lib/unfinished-uploads";

type IntakeScope = {
  bindings: Set<symbol>;
  presentation: symbol | null;
  operation: symbol | null;
  draft: symbol | null;
  recordOwner: symbol | null;
  unpersisted: UnfinishedUploads | null;
};
export const intakeScopes = new Map<string, IntakeScope>();

export function releaseScope(scope: string, entry: IntakeScope) {
  if (!entry.bindings.size && !entry.operation && !entry.unpersisted && intakeScopes.get(scope) === entry)
    intakeScopes.delete(scope);
}
