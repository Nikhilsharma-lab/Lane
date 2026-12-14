// PROTOTYPE (#616), throwaway: Settings → Notifications in three shapes, and the page an email's unsubscribe link
// opens in two. Lives on `prototype/notifications-settings` only; never merged. No database or server calls.
import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { NotificationsPrototype } from "./prototype";

export const metadata = { title: "Prototype: Notifications" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const params = await searchParams;
  // The Settings frame reads its open section from the address.
  if (!params.section)
    redirect(`/prototype/notifications?${new URLSearchParams({ ...params, section: "inbox-delivery" })}`);
  return (
    <Suspense>
      <NotificationsPrototype />
    </Suspense>
  );
}
