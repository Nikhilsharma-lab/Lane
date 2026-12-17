export const ROLES = ["admin", "member", "guest", "viewer"];
const VIEWER_REFUSED =
  "You’re a Viewer in this workspace, so you can read and comment but can’t change anything. Ask an Admin if you need to.";
/** Non-Admin roles, and what each is told by an action whose own refusal is `line`. */
export const refusedAs = (line: string): [role: string, refusal: string][] => [
  ["member", line],
  ["guest", line],
  ["viewer", VIEWER_REFUSED],
];
