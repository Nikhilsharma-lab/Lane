import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RETURN_ADDRESS_HEADER } from "@/lib/auth-return-address";
import { readSession } from "@/lib/session";
import type { AuthBrowser } from "@/test/auth-route-browser";
import { markupWords, withoutHidden } from "@/test/exposed-markup";
import OnboardingPage from "./page";

export type Query = Record<string, string | string[] | undefined>;
export const props = (query: Query) => ({ searchParams: Promise.resolve(query) });

/** The words the browser's person sees at /onboarding, or where they're sent. */
export async function open(browser: AuthBrowser, query: Query = {}) {
  const address = query.step ? "/onboarding?step=role" : "/onboarding";
  try {
    const page = await browser.action<ReactNode>(() => OnboardingPage(props(query)), {
      [RETURN_ADDRESS_HEADER]: address,
    });
    const html = renderToStaticMarkup(createElement("div", null, page));
    return {
      text: markupWords(withoutHidden(html))
        .replace(/ ([.,])/g, "$1")
        .replaceAll("&#x27;", "'"),
    };
  } catch (error) {
    const digest = (error as { digest?: string }).digest;
    if (!digest?.startsWith("NEXT_REDIRECT;")) throw error;
    return { sentTo: digest.split(";")[2] };
  }
}
export const sessionOf = (browser: AuthBrowser) => browser.action(() => readSession());
