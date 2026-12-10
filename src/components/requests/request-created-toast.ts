import type { ToastOptions } from "@/components/arc/toast-stack/toast-stack";

type CreatedToast = {
  hidden?: boolean;
  onOpen?: () => void;
  onShow?: () => void;
};

/**
 * Plan item 2.3: the one place the create toast's copy lives, for the composer
 * dialog wherever it opens. When the list's filters leave the new Request out, the toast
 * says so and offers to show it; filters are never cleared silently. The
 * alignment increment changes "Open and ready to be picked up." here once its
 * guard ships.
 */
function createdToast(title: string, { hidden = false, onOpen, onShow }: CreatedToast): ToastOptions {
  if (hidden) {
    return {
      type: "success",
      title,
      description: "It’s hidden by your current filters.",
      action: onShow ? { label: "Show it", onClick: onShow } : undefined,
      duration: 10_000,
    };
  }
  return {
    type: "success",
    title,
    description: "Open and ready to be picked up.",
    action: onOpen ? { label: "Open Request", onClick: onOpen } : undefined,
  };
}

export const requestCreatedToast = (options: CreatedToast) => createdToast("Request created", options);

/** #565: a follow-up created from the Requests list's row menu, told the way a new Request is. */
export const followUpCreatedToast = (options: CreatedToast) => createdToast("Follow-up Request created", options);
