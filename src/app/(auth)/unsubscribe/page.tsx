import type { Metadata } from "next";

import { openUnsubscribe } from "@/lib/unsubscribe";
import { UnsubscribeScreen } from "./unsubscribe-screen";

// Each address carries a person's token, so no search engine keeps one.
export const metadata: Metadata = { title: "Turn off notifications", robots: { index: false, follow: false } };

type Props = { searchParams: Promise<{ token?: string | string[] }> };

/**
 * #625 (approved in #616): the turn-off link in every notification email, opened signed in or out. Opening it
 * changes nothing; only Turn off notifications does. Who and which workspace come from the link's signed token.
 */
export default async function UnsubscribePage({ searchParams }: Props) {
  const { token } = await searchParams;
  return <UnsubscribeScreen opened={await openUnsubscribe(typeof token === "string" ? token : null)} />;
}
