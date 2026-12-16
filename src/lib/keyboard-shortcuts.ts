/**
 * Plan item 2.4 (decisions 8.24 and 8.25): every keyboard shortcut Lane
 * supports, in one map. The `?` overlay renders from it, and a unit test keeps
 * it free of clashes. Handlers own registration; this map only describes them.
 */
export type ShortcutScope = "anywhere" | "list" | "preview" | "detail" | "inbox" | "forms";

export type Shortcut = {
  /** The keys as shown, one entry per interchangeable alternative ("J" or "↓"); a chord is one string ("Shift F10"). Keys that do different things get their own entries. */
  keys: string[];
  label: string;
};

export type ShortcutGroup = { scope: ShortcutScope; title: string; shortcuts: Shortcut[] };

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    scope: "anywhere",
    title: "Anywhere",
    shortcuts: [
      { keys: ["C"], label: "New Request" },
      { keys: ["/"], label: "Search workspace" },
      { keys: ["["], label: "Show or hide sidebar" },
      { keys: ["?"], label: "Show or hide keyboard shortcuts" },
      { keys: ["⌘ K", "Ctrl K"], label: "Open command palette" },
      // The toast region's name is "Messages (Alt+T)" (src/app/layout.tsx), apart from the sidebar's Inbox.
      { keys: ["Alt T"], label: "Go to messages, such as Undo" },
    ],
  },
  {
    scope: "list",
    title: "Requests list",
    shortcuts: [
      { keys: ["J", "↓"], label: "Next row" },
      { keys: ["K", "↑"], label: "Previous row" },
      { keys: ["Home"], label: "First row on the page" },
      { keys: ["End"], label: "Last row on the page" },
      { keys: ["→"], label: "Expand a group, then go to its first Request" },
      { keys: ["←"], label: "Collapse a group, or go to the Request’s group" },
      { keys: ["Enter"], label: "Open the Request, or show or hide the group" },
      { keys: ["Space"], label: "Show or hide the preview beside the list" },
      { keys: ["]"], label: "Show or hide the details beside the preview" },
      { keys: ["X"], label: "Select or deselect the Request" },
      { keys: ["Esc"], label: "Clear the selection" },
      { keys: ["F"], label: "Add a filter" },
      { keys: ["Shift F10"], label: "Request actions" },
    ],
  },
  // Plan item 2.12, #636: the preview shows the focused row's Request (J and K above); Enter on the row opens the page.
  {
    scope: "preview",
    title: "Request preview",
    shortcuts: [{ keys: ["Esc"], label: "Close a form in the preview (in the Inbox, the preview)" }],
  },
  // Plan item 2.5 (decision D1): the arrows move between Requests only from the previous and next buttons.
  {
    scope: "detail",
    title: "Request detail",
    shortcuts: [
      { keys: ["J"], label: "Next Request" },
      { keys: ["K"], label: "Previous Request" },
      { keys: ["]"], label: "Show or hide the details" },
      { keys: ["Esc"], label: "Close a form or menu, then back to Requests" },
    ],
  },
  // Plan item 2.7 (decision 8.10) and #204: on the Inbox page. Enter is the row's own activation; Esc is the preview's.
  {
    scope: "inbox",
    title: "Inbox",
    shortcuts: [
      { keys: ["J", "↓"], label: "Next item" },
      { keys: ["K", "↑"], label: "Previous item" },
      { keys: ["Home"], label: "First item" },
      { keys: ["End"], label: "Last item" },
      { keys: ["Enter"], label: "Open the Request beside the list" },
      { keys: ["Esc"], label: "Close the preview, back to its item" },
    ],
  },
  { scope: "forms", title: "Forms", shortcuts: [{ keys: ["⌘ Enter", "Ctrl Enter"], label: "Submit" }] },
];

/** The hints the row menu shows. Only actions the menu itself can run carry one. */
// #636: Preview has none: Space folds the preview now, and the menu's Preview shows its own row in it.
export const ROW_MENU_HINTS = { select: "X", open: "Enter" } as const;
