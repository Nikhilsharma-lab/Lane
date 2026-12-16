import { confirmUnsubscribe, UNSUBSCRIBE_PAGE } from "@/lib/unsubscribe";

/**
 * #625 (spec #620): the address every notification email names in `List-Unsubscribe`. A mail app's own Unsubscribe
 * button POSTs `List-Unsubscribe=One-Click` here (RFC 8058), with no page and no session; the signed token in the
 * address says who and which workspace, and that workspace goes to Off. A GET (a person, or a scanner, following the
 * address) changes nothing and goes to the confirm-first page instead.
 */
const NO_STORE = { "Cache-Control": "private, no-store" };
const tokenOf = (request: Request) => new URL(request.url).searchParams.get("token");

export async function POST(request: Request) {
  const answer = await confirmUnsubscribe(tokenOf(request));
  if (answer.screen === "broken")
    return Response.json({ error: "This link doesn’t work." }, { status: 400, headers: NO_STORE });
  return Response.json({ off: true }, { headers: NO_STORE });
}

export function GET(request: Request) {
  const { search } = new URL(request.url);
  return Response.redirect(new URL(`${UNSUBSCRIBE_PAGE}${search}`, request.url), 303);
}
