import { expect, type Browser, type Page } from "@playwright/test";

import { createRoleWorkspace, hydrated, seedRoleRequest } from "./helpers/role-workspace";

export const TITLES = ["Ada's request", "Mina's request", "Gita's request", "Vera's request"];

export const main = (page: Page) => page.getByRole("main");
export const requestLink = (page: Page, title: string) => main(page).getByRole("link", { name: title, exact: true });
const requestTitle = (page: Page, title: string) => page.getByRole("heading", { name: title, level: 1, exact: true });
export const button = (page: Page, name: string) => main(page).getByRole("button", { name, exact: true });
export const commentBox = (page: Page) => page.getByRole("combobox", { name: "Comment", exact: true });
export const commentBy = (page: Page, name: string) => page.getByRole("article", { name: `Comment by ${name}` });
export const priorityPicker = (page: Page) => main(page).getByRole("combobox", { name: /^Priority: / });
export const people = (page: Page) => page.getByRole("list", { name: "People in this workspace" });
export const invitations = (page: Page) => page.getByRole("list", { name: "Pending invitations" });
export const roleOf = (page: Page, name: string, role: string) =>
  people(page).getByRole("combobox", { name: `Role for ${name}: ${role}`, exact: true });
export const settingsLink = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name, exact: true });

/** All four roles in one workspace, with a Request from each; the Viewer's dates from before they were one. */
export async function teamWithRequests(browser: Browser) {
  const team = await createRoleWorkspace(browser, "Harbour");
  try {
    const { admin, member, guest, viewer } = team.people;
    const requests = {
      admin: await seedRoleRequest(team.orgId, admin, "Ada's request", { prd: true }),
      member: await seedRoleRequest(team.orgId, member, "Mina's request", { prd: true }),
      guest: await seedRoleRequest(team.orgId, guest, "Gita's request", { guestSubmission: true }),
      viewer: await seedRoleRequest(team.orgId, viewer, "Vera's request"),
    };
    return { ...team, requests };
  } catch (error) {
    await team.close();
    throw error;
  }
}

export async function openRequest(page: Page, id: string, title: string) {
  await page.goto(`/requests/${id}`);
  await expect(requestTitle(page, title)).toBeVisible();
}

export async function openMembers(page: Page) {
  await page.goto("/settings/members");
  await expect(people(page)).toBeVisible();
  await hydrated(page.getByRole("searchbox", { name: "Search people" }));
}

export async function sendComment(page: Page, body: string) {
  await hydrated(commentBox(page));
  await commentBox(page).fill(body);
  await button(page, "Post comment").click();
}

/** Comments, and waits until the server has it: the thread shows it before that. */
export async function comment(page: Page, body: string) {
  await sendComment(page, body);
  await expect(page.getByRole("status").filter({ hasText: "Comment posted." })).toBeAttached();
}

export async function pickPriority(page: Page, label: string) {
  await hydrated(priorityPicker(page));
  await priorityPicker(page).click();
  await page.getByRole("option", { name: label, exact: true }).click();
}

export async function openInvite(page: Page, email: string, role: string) {
  await button(page, "Invite people").click();
  const dialog = page.getByRole("dialog", { name: "Invite people" });
  await dialog.getByLabel("Email address").fill(email);
  await dialog.getByText(role, { exact: true }).click();
  await expect(dialog.getByRole("radio", { name: new RegExp(`^${role}`) })).toBeChecked();
  return dialog;
}

/** The list shows exactly these people's Requests, and so does what Lane's search answers, whatever a screen shows. */
export async function expectReads(page: Page, orgId: string, titles: string[]) {
  await page.goto("/");
  for (const title of titles) await expect(requestLink(page, title)).toBeVisible();
  for (const title of TITLES.filter((each) => !titles.includes(each)))
    await expect(page.getByText(title)).toHaveCount(0);
  const answer = await page.request.get(`/api/search?org=${orgId}&q=request`);
  expect(answer.status()).toBe(200);
  const found = await answer.text();
  expect(TITLES.filter((title) => found.includes(title))).toEqual(titles);
}
