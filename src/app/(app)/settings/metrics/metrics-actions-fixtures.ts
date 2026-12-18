export const PREFIX = "org_metrics_actions_";
export const ADMIN = "user_metrics_actions_admin",
  MEMBER = "user_metrics_actions_member",
  VIEWER = "user_metrics_actions_viewer";
export const ROLES = { admin: [ADMIN, "admin"], member: [MEMBER, "member"], viewer: [VIEWER, "viewer"] } as const;

export const actions = () => import("./actions");
export const library = () => import("@/lib/metrics-library");
export const trialStarts = {
  name: "Trial starts",
  unit: "count",
  link: "https://analytics.example.test/trials",
  howCounted: "Trials started per week.",
};
