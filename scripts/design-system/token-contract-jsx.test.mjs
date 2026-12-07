import { test } from "node:test";
import assert from "node:assert/strict";
import * as tokenContract from "./token-contract-jsx.mjs";
import { auditFixture } from "./token-contract-fixture.mjs";

test("static style objects and Motion dimensions cannot hide outside the style prop", () => {
  for (const source of [
    'const appearance = { color: "#fff" }',
    "const shown = { width: 28, marginRight: 2 }",
    "const view = <motion.div animate={{ width: 28 }} />",
    'const style = { fontFamily: "Arial" }',
  ]) {
    assert.ok(tokenContract.auditInlineStyles(source).length, source);
  }
  assert.deepEqual(
    tokenContract.auditInlineStyles(
      'const shown = { width: "var(--size-inner-small)", height: measuredHeight }; const frame = { opacity: 0, scale: 1 };',
    ),
    [],
  );
});
test("utility classes cannot introduce a parallel palette or arbitrary design literals", () => {
  assert.equal(typeof tokenContract.auditUtilityClasses, "function");
  for (const source of [
    'const x = <div className="bg-blue-500" />',
    'const x = <div className={cn("p-[12px]", classes.row)} />',
    'const x = <div className="text-[#fff]" />',
  ])
    assert.ok(tokenContract.auditUtilityClasses(source).length);
  assert.deepEqual(
    tokenContract.auditUtilityClasses('const x = <div className="p-4 text-foreground bg-background w-full" />'),
    [],
  );
});

test("search inputs have one shared component owner", () => {
  assert.equal(typeof tokenContract.auditSharedControls, "function");
  for (const prop of ['type="search"', 'type={"search"}', 'role="searchbox"']) {
    const source = `const view = <input ${prop} />`;
    assert.equal(tokenContract.auditSharedControls(source, "src/components/shell/page.tsx").length, 1);
    assert.deepEqual(tokenContract.auditSharedControls(source, "src/components/arc/search-field/search-field.tsx"), []);
  }
  assert.deepEqual(
    tokenContract.auditSharedControls('const view = <SearchField label="Search" value="" onValueChange={change} />'),
    [],
  );
  assert.deepEqual(tokenContract.auditSharedControls('const view = <input type="file" />'), []);
});
test("inline styles cannot bypass the CSS contract", async () => {
  const { auditInlineStyles } = await import("./token-contract-jsx.mjs");
  assert.ok(auditInlineStyles('const x = <div style={{ padding: 12, borderRadius: "8px" }} />').length);
  assert.ok(auditInlineStyles("const x = <div style={{ fontWeight: 500 }} />").length);
  assert.deepEqual(
    auditInlineStyles(
      'const x = <div style={{ padding: "var(--space-3)", width: measuredWidth, opacity: "var(--lane-opacity-disabled)" }} />',
    ),
    [],
  );
  assert.deepEqual(auditInlineStyles('const x = <svg width={24} viewBox="0 0 24 24" />'), []);
});

test("product code draws key caps only through the shared KeyCap", () => {
  assert.equal(typeof tokenContract.auditKeyCaps, "function");
  assert.equal(
    tokenContract.auditKeyCaps(
      "const hint = <p>Press <kbd className={styles.key}>C</kbd></p>",
      "src/components/shell/hint.tsx",
    ).length,
    1,
  );
  assert.deepEqual(
    tokenContract.auditKeyCaps("const hint = <p>Press <KeyCap>C</KeyCap></p>", "src/components/shell/hint.tsx"),
    [],
  );
  assert.deepEqual(
    tokenContract.auditKeyCaps(
      "const cap = <kbd className={styles.kbd}>C</kbd>",
      "src/components/arc/shortcut-recorder/shortcut-recorder.tsx",
    ),
    [],
  );
  // Arc components installed into Lane draw their keys with KeyCap too; only Arc's own key cap source is exempt.
  assert.equal(
    tokenContract.auditKeyCaps(
      "const tip = <span>Search<kbd>/</kbd></span>",
      "src/components/arc/blocks/workspace-sidebar/workspace-sidebar.tsx",
    ).length,
    1,
  );
  assert.equal(
    tokenContract.auditKeyCaps(
      "const row = <kbd className={styles.shortcut}>1</kbd>",
      "src/components/arc/radio-group/radio-group.tsx",
    ).length,
    1,
  );
  assert.deepEqual(tokenContract.auditKeyCaps("const cap = <kbd>C</kbd>", "src/components/keyboard/key-caps.tsx"), []);
  const errors = auditFixture({ "src/app/hint.tsx": "export const Hint = () => <kbd>/</kbd>\n" }).errors;
  assert.equal(errors.length, 1, errors.join("\n"));
  assert.match(errors[0], /^src\/app\/hint\.tsx:1 .*KeyCap/);
});
