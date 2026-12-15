import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ToastStackProvider } from "@/components/arc/toast-stack/toast-stack";
import {
  encodeMentions,
  insertMention,
  mentionOptions,
  mentionPickerKey,
  mentionToken,
  readMentionQuery,
} from "@/lib/comment-mentions";
import { AppProviders } from "@/test/app-providers";
import type { RequestComment, RequestDetail } from "./detail-view";

// #623: the comment box's @ picker and how a posted mention reads. The UI suite has no DOM, so the picker's keyboard
// behaviour is driven through the same functions the comment box calls on each key, and the page is rendered as markup.
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/requests/request-1",
}));
vi.mock("@/app/(app)/requests/[id]/actions", () => ({
  addComment: vi.fn(),
  pickUpRequest: vi.fn(),
  markDone: vi.fn(),
  undoMarkDone: vi.fn(),
  setRequestPriority: vi.fn(),
  deleteRequest: vi.fn(),
  getAttachmentDownloadUrl: vi.fn(),
}));
vi.mock("@/app/(app)/requests/[id]/mention-actions", () => ({ loadMentionPeople: vi.fn() }));

import { RequestDetailPane } from "./request-detail-pane";

const PEOPLE = [
  { id: "u_ada", name: "Ada Admin" },
  { id: "u_gita", name: "Gita Guest" },
  { id: "u_mina", name: "Mina Member" },
  { id: "u_mo", name: "Mo Moreno" },
  { id: "u_rae", name: "Rae Requester" },
  { id: "u_vera", name: "Vera Viewer" },
];
const names = (people: { name: string }[]) => people.map((person) => person.name);

describe("the @ picker", () => {
  it("opens when @ starts a word, and not inside an address", () => {
    expect(readMentionQuery("@", 1)).toEqual({ start: 0, term: "" });
    expect(readMentionQuery("Thanks @mi", 10)).toEqual({ start: 7, term: "mi" });
    expect(readMentionQuery("mail ada@example.test", 21)).toBeNull();
    expect(readMentionQuery("Thanks @mi and", 14)).toBeNull();
  });

  it("lists the people who can see the Request, filtered by any part of their name as you type", () => {
    expect(names(mentionOptions(PEOPLE, { start: 0, term: "" }))).toEqual(names(PEOPLE).slice(0, 5));
    expect(names(mentionOptions(PEOPLE, { start: 0, term: "m" }))).toEqual(["Mina Member", "Mo Moreno"]);
    expect(names(mentionOptions(PEOPLE, { start: 0, term: "mor" }))).toEqual(["Mo Moreno"]);
    expect(names(mentionOptions(PEOPLE, { start: 0, term: "VIEW" }))).toEqual(["Vera Viewer"]);
    expect(mentionOptions(PEOPLE, { start: 0, term: "zed" })).toEqual([]);
  });

  it("moves with the arrow keys, wrapping at either end, picks with Enter or Tab and closes on Escape", () => {
    const options = mentionOptions(PEOPLE, { start: 0, term: "m" });
    expect(mentionPickerKey("ArrowDown", 0, options)).toEqual({ kind: "move", active: 1 });
    expect(mentionPickerKey("ArrowDown", 1, options)).toEqual({ kind: "move", active: 0 });
    expect(mentionPickerKey("ArrowUp", 0, options)).toEqual({ kind: "move", active: 1 });
    expect(mentionPickerKey("Enter", 1, options)).toEqual({ kind: "choose", person: PEOPLE[3] });
    expect(mentionPickerKey("Tab", 0, options)).toEqual({ kind: "choose", person: PEOPLE[2] });
    expect(mentionPickerKey("Escape", 0, options)).toEqual({ kind: "close" });
    expect(mentionPickerKey("a", 0, options)).toBeNull();
    expect(mentionPickerKey("Enter", 0, [])).toBeNull();
  });

  it("puts the picked name in the box with the caret after it, and a space unless punctuation follows", () => {
    expect(insertMention("Thanks @mi", 10, { start: 7, term: "mi" }, PEOPLE[2])).toEqual({
      text: "Thanks @Mina Member ",
      caret: 20,
    });
    expect(insertMention("Thanks @mi, see above", 10, { start: 7, term: "mi" }, PEOPLE[2])).toEqual({
      text: "Thanks @Mina Member, see above",
      caret: 19,
    });
  });

  it("posts each name of someone who can see the Request as a mention of them, and nothing else", () => {
    const body = encodeMentions("@Mina Member and @Mo Moreno: ping @Mina. Mail ada@Ada Admin.", PEOPLE);
    expect(body).toBe(`${mentionToken("u_mina")} and ${mentionToken("u_mo")}: ping @Mina. Mail ada@Ada Admin.`);
    // The longer of two names that start the same wins.
    expect(encodeMentions("@Mo Moreno", [{ id: "u_mo1", name: "Mo" }, ...PEOPLE])).toBe(mentionToken("u_mo"));
  });
});

const request = {
  id: "request-1",
  requestNumber: 7,
  priority: "none",
  title: "Checkout fails on mobile",
  description: "People can't pay on phones.",
  classification: "problem",
  status: "open",
  createdBy: "user_reader",
  createdAt: new Date("2026-10-20T10:00:00Z"),
  creatorName: "Robin",
  agreementRevision: 1,
} as unknown as RequestDetail;

const render = (comments: RequestComment[], readOnly = false) =>
  renderToStaticMarkup(
    createElement(
      ToastStackProvider,
      null,
      createElement(
        AppProviders,
        null,
        createElement(RequestDetailPane, {
          request,
          comments,
          attachments: [],
          returnHref: "/",
          orgId: "org_test",
          isGuest: false,
          currentUserId: "user_reader",
          viewerName: "Robin",
          isAdmin: false,
          readOnly,
        }),
      ),
    ),
  );
const mention = (name: string) => new RegExp(`<span class="[^"]*mention[^"]*">@${name}</span>`);

describe("a posted mention", () => {
  const posted = (body: string, mentions: Record<string, string>): RequestComment => ({
    id: "c1",
    body,
    createdAt: new Date("2026-10-21T10:00:00Z"),
    authorName: "Robin",
    mentions,
  });

  it("reads as the person's current name, set apart from the text", () => {
    const html = render([posted(`${mentionToken("u_mina")} can you check?`, { u_mina: "Mina Moreno" })]);
    expect(html).toMatch(mention("Mina Moreno"));
    expect(html).toContain("can you check?");
    expect(html).not.toContain("u_mina");
  });

  // As the email says it (email-digest.ts): never a raw token, and no name for someone who can't see the Request.
  it("shows a mention of someone who can't be named, who left or can't see the Request, as @someone", () => {
    const html = render([posted(`${mentionToken("u_outsider")} hello`, {})]);
    expect(html).toContain("@someone hello");
    expect(html).not.toContain("u_outsider");
    expect(html).not.toContain("&lt;@");
    expect(html).not.toMatch(/class="[^"]*mention/);
  });

  it("sets apart only real mentions, not a typed @ and a name", () => {
    const html = render([posted("@Robin typed this by hand", {})]);
    expect(html).toContain("@Robin typed this by hand");
    expect(html).not.toMatch(/class="[^"]*mention/);
  });

  it("keeps web addresses as links beside a mention", () => {
    const html = render([posted(`${mentionToken("u_mina")} see https://example.com/a`, { u_mina: "Mina" })]);
    expect(html).toMatch(mention("Mina"));
    expect(html).toContain('href="https://example.com/a"');
  });
});

describe("the comment box", () => {
  it("is a combobox for the @ picker, closed until @ is typed", () => {
    const html = render([]);
    expect(html).toMatch(/<textarea[^>]*role="combobox"/);
    expect(html).toMatch(/<textarea[^>]*aria-autocomplete="list"/);
    expect(html).toMatch(/<textarea[^>]*aria-expanded="false"/);
    expect(html).not.toContain('role="listbox"');
  });
});
