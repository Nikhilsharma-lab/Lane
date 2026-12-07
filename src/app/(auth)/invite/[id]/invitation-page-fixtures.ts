import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readSession } from "@/lib/session";
import { AuthBrowser } from "@/test/auth-route-browser";
import { markupWords, withoutHidden } from "@/test/exposed-markup";
import { generateMetadata } from "./page";

export const SIGNED_OUT = () => new AuthBrowser();
export const props = (id: string) => ({ params: Promise.resolve({ id }) });
const draw = (node: ReactNode) => renderToStaticMarkup(createElement("div", null, node)).replace(/<!--.*?-->/g, "");
export const words = (html: string) =>
  markupWords(withoutHidden(html))
    .replace(/ ([.,])/g, "$1")
    .replaceAll("&#x27;", "'");
export const titleOf = (browser: AuthBrowser, id: string) =>
  browser.action(async () => (await generateMetadata(props(id))).title);
export const sessionOf = (browser: AuthBrowser) => browser.action(() => readSession());
export const accept = (browser: AuthBrowser, invitationId: string) =>
  browser.post("/organization/accept-invitation", { invitationId });

export { draw };
