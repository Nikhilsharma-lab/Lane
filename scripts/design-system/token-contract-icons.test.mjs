import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as tokenContract from "./token-contract-icons.mjs";
import { auditTree } from "./token-contract.mjs";

test("Lucide icons cannot set fixed dimensions through props or aliases", () => {
  assert.equal(typeof tokenContract.auditIcons, "function", "icon auditing must be part of the shared contract");
  for (const prop of ["size={24}", 'size="24"', "width={18}", "height={18}", 'size={"1rem"}']) {
    assert.equal(
      tokenContract.auditIcons(`import { Send as SendIcon } from 'lucide-react'; const view = <SendIcon ${prop} />`)
        .length,
      1,
      prop,
    );
  }
  assert.equal(
    tokenContract.auditIcons(`import * as Icons from 'lucide-react'; const view = <Icons.Send size={24} />`).length,
    1,
  );
});

test("dynamic icon slots and LucideIcon-typed bindings use the same contract", () => {
  assert.equal(typeof tokenContract.auditIcons, "function");
  for (const source of [
    `import { type LucideIcon } from 'lucide-react'; const Icon: LucideIcon = chooseIcon(); const view = <Icon size={24} />`,
    `import { type LucideIcon as Glyph } from 'lucide-react'; function Control({ icon: Icon }: { icon: Glyph }) { return <Icon size={24} /> }`,
    `import { type LucideIcon } from 'lucide-react'; type Props = { endIcon?: LucideIcon }; function Control({ endIcon: End }: Props) { return <End size={24} /> }`,
    `import { type LucideIcon } from 'lucide-react'; interface Props { icon: LucideIcon } function Control({ icon: Glyph }: Props) { return <Glyph size={24} /> }`,
    `import { Check, X } from 'lucide-react'; const Icon = selected ? Check : X; const view = <Icon width={24} />`,
    `import { Check, X } from 'lucide-react'; const icons = { success: Check, error: X }; const Icon = icons[state]; const view = <Icon height={24} />`,
    `const view = <status.icon size={24} />`,
  ])
    assert.equal(tokenContract.auditIcons(source).length, 1, source);
});

test("fixed Tailwind icon dimensions are rejected including variants and conditional classes", () => {
  assert.equal(typeof tokenContract.auditIcons, "function");
  for (const value of [
    '"size-4"',
    '"h-4 w-5"',
    '"md:size-6"',
    '"!size-[18px]"',
    '"size-[1.25rem]"',
    '"size-4!"',
    'cn("size-4", styles.icon)',
    'small ? "size-3" : "size-4"',
  ]) {
    assert.ok(
      tokenContract.auditIcons(`import { Send } from 'lucide-react'; const view = <Send className={${value}} />`)
        .length,
      value,
    );
  }
});

test("custom outer SVG dimensions use tokens while drawing geometry stays literal", () => {
  assert.equal(typeof tokenContract.auditIcons, "function");
  assert.equal(
    tokenContract.auditIcons(
      '<svg width="16" height={16} viewBox="0 0 16 16"><rect width="14" height="14" /><path d="M0 0h16" /></svg>',
    ).length,
    2,
  );
  assert.deepEqual(
    tokenContract.auditIcons(
      '<svg data-ui-icon viewBox="0 0 16 16"><defs><mask id="cutout" width="16" height="16"><rect width="16" height="16" /></mask></defs><path d="M0 0h16" strokeWidth={1.5} /></svg>',
    ),
    [],
  );
});

test("icons accept shared defaults, semantic roles and token dimensions", () => {
  assert.equal(typeof tokenContract.auditIcons, "function");
  for (const attributes of [
    "",
    'data-icon-size="xs"',
    'data-icon-size="2xl"',
    'size="var(--icon-size-sm)"',
    'width="var(--icon-size-md)" height="var(--icon-size-md)"',
    'className="size-[var(--icon-size-md)]"',
    'className="size-(--icon-size-sm)"',
    "className={styles.icon}",
  ]) {
    assert.deepEqual(
      tokenContract.auditIcons(`import { Send } from 'lucide-react'; const view = <Send ${attributes} />`),
      [],
      attributes,
    );
  }
  assert.deepEqual(tokenContract.auditIcons('<svg data-ui-icon data-icon-size="md" viewBox="0 0 24 24" />'), []);
  assert.deepEqual(
    tokenContract.auditIcons('<Button size="sm" /><div className="size-4" /><img width="40" height="40" />'),
    [],
  );
  assert.deepEqual(
    tokenContract.auditIcons(
      `import { Send } from 'lucide-react'; const Banner = () => <Send />; const view = <Banner className="w-48" />`,
    ),
    [],
  );
});

test("unsupported icon roles cannot silently fall back to the default", () => {
  assert.equal(typeof tokenContract.auditIcons, "function");
  assert.equal(
    tokenContract.auditIcons(`import { Send } from 'lucide-react'; const view = <Send data-icon-size="giant" />`)
      .length,
    1,
  );
  assert.equal(tokenContract.auditIcons('<svg data-ui-icon data-icon-size="16" />').length, 1);
});

test("the application audit combines CSS, inline style and icon violations", () => {
  const root = mkdtempSync(join(tmpdir(), "lane-icon-contract-"));
  try {
    for (const folder of ["app", "components", "styles"]) mkdirSync(join(root, "src", folder), { recursive: true });
    writeFileSync(join(root, "src/styles/controls.css"), ".control { gap: 8px; }");
    writeFileSync(
      join(root, "src/components/control.tsx"),
      `import { Send } from 'lucide-react'; const control = <Send size={24} style={{ margin: 8 }} />`,
    );
    const errors = auditTree(root);
    assert.equal(errors.length, 3);
    assert.ok(errors.some((error) => error.includes("gap: 8px")));
    assert.ok(errors.some((error) => error.includes("inline margin: 8")));
    assert.ok(errors.some((error) => error.includes("icon Send size={24}")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
