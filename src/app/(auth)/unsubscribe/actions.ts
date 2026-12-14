"use server";

import { revalidatePath } from "next/cache";
import { confirmUnsubscribe, type UnsubscribeScreen } from "@/lib/unsubscribe";

/**
 * #625: Turn off notifications, on the unsubscribe page. It takes no workspace and no person from the page: both come
 * from the token the server signed into the email's link, which the server checks here. No session is read, so it
 * works signed out, and a signed-in visitor can't turn off anyone but the token's person.
 */
export async function turnOffNotifications(data: { token: string }): Promise<UnsubscribeScreen> {
  const answer = await confirmUnsubscribe(data?.token);
  if (answer.screen === "done") revalidatePath("/settings/profile");
  return answer;
}
