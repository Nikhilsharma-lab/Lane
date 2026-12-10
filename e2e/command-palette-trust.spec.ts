import { test } from "./helpers/test";
import { cleanupTestWorkspace, seedTestRequest } from "./helpers/cleanup";
import { createTestUser, deleteTestUser } from "./helpers/test-user";
import { provisionAndSignIn } from "./helpers/auth";
import { productionBuildStep } from "./helpers/production-build";
import {
  closesOnLaterPageChange,
  copiesShowMessage,
  highlightLoadsAhead,
  impactHasItsOwnEntry,
  keepsEntriesAndKeys,
  keepsLettersWhileLoading,
  staysOpenThroughPageChange,
} from "./command-palette-trust-palette-steps";
import { escapeGoesToPopupOverTip, jumpBarOpensPalette } from "./command-palette-trust-frame-keys-steps";
import {
  paletteListFades,
  phoneShortcutsKeepHeader,
  shortcutsEvenAndInstant,
  shortWindowScrollsAndFades,
} from "./command-palette-trust-shortcuts-steps";

// #268 (Build 4 of #256): ⌘K you can trust, the Jump to… bar, key hints and the shortcuts dialog. Walk findings
// A11 (broken), A12, A13, A14, A124 and A125 from docs/walks/2026-10-26-screen-walk/A1-app-frame.md, driven as a
// person would: real clicks and keys, never a palette action called directly. The load-ahead step needs a production
// build (LANE_E2E_START=1, #545): `next dev` never reads a page ahead, so it skips that step.

test("⌘K stays open through a page change, keeps what is typed, finds Impact, confirms copies, and the frame shows its keys", async ({
  page,
  context,
}, testInfo) => {
  test.setTimeout(900_000);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const owner = await createTestUser("palette-trust-owner");
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await provisionAndSignIn(page, owner, { name: "Palette Trust", workspaceName: "Palette trust" });
    const request = await seedTestRequest(owner.id, "Palette trust request");

    await test.step("A12: letters typed while the palette's code is still loading are kept, and C, / and J fire nothing", async () => {
      await keepsLettersWhileLoading(page);
    });

    await test.step("A11: ⌘K pressed while a page is on its way stays open when it lands, focused, with the text", async () => {
      await staysOpenThroughPageChange(page);
    });

    await test.step("A11: a page change that starts after ⌘K closes it", async () => {
      await closesOnLaterPageChange(page);
    });

    await test.step("A13: Impact has its own entry, next to Inbox", async () => {
      await impactHasItsOwnEntry(page);
    });

    await productionBuildStep(
      "feel idea 11: highlighting an entry that opens another page starts loading it",
      "`next dev` reads no page ahead",
      async () => {
        await highlightLoadsAhead(page);
      },
    );

    await test.step("A14: Copy link and Copy code show a message on screen as well as saying it", async () => {
      await copiesShowMessage(page, request);
    });

    await test.step("the palette keeps Change priority…, the current Request's entries and several keys per entry", async () => {
      await keepsEntriesAndKeys(page);
    });

    await test.step("the Jump to… bar opens the palette on desktop with the sidebar expanded, and hides otherwise", async () => {
      await jumpBarOpensPalette(page, testInfo);
    });

    await test.step("with a sidebar tip showing behind it, Escape goes to the popup on top: C, ?, and Change priority's step back", async () => {
      await escapeGoesToPopupOverTip(page, request);
    });

    await test.step("A125 and A122: the shortcuts dialog spaces rows evenly and appears at once under reduced motion", async () => {
      await shortcutsEvenAndInstant(page, testInfo);
    });

    await test.step("A desktop window too short for the list scrolls it, and the cut edge fades until the end", async () => {
      await shortWindowScrollsAndFades(page, testInfo);
    });

    await test.step("Fix round 5: ⌘K's cut list fades at its bottom edge, light and dark, reduced motion too, and the highlight clears the fade", async () => {
      await paletteListFades(page, testInfo);
    });

    await test.step("A124: on a phone the shortcuts dialog's title and close stay in place while the list scrolls", async () => {
      await phoneShortcutsKeepHeader(page, testInfo);
    });
  } finally {
    await cleanupTestWorkspace(owner.id);
    await deleteTestUser(owner.id);
  }
});
