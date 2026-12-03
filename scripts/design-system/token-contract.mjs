import postcss from "postcss";
import ts from "typescript";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve, relative, join } from "node:path";
import { pathToFileURL } from "node:url";
import { luminance, parseColour } from "./colour.mjs";

// Source definitions are audited separately by provenance. Consumers have no blanket vendor exemption.
// A policy names where values may be written and which file owns shared control tokens. The one theme
// file (#87) is the only place values live; Arc's foundation is locked by arc-source-check and loads in
// a lower cascade layer; the bridge is policed by auditBridge instead, so a value there is reported once.
export const themeFiles = {
  theme: "src/styles/theme.css",
  bridge: "src/styles/theme-bridge.css",
  foundation: "src/components/arc/foundation.css",
};
const themePolicy = (files = themeFiles) => ({
  sources: new Set([files.theme, files.foundation, files.bridge]),
  controlOwner: files.bridge,
});
const length = /(?<![\w-])-?(?:\d*\.)?\d+(?:px|rem|em|ms|s|pt|ch|ex|cap|lh|rlh)\b/gi;
const paint =
  /#[\da-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|hwb|color|color-mix)\(|(?<![\w-])(?:black|white|red|blue|green|gray|grey)\b(?!-)/i;

export function auditCss(css, file = "component.css", policy = themePolicy()) {
  const { sources, controlOwner } = policy;
  const errors = [];
  const tree = postcss.parse(css, { from: file });
  // Light and dark differences live in the theme file as tokens with both values; a dark
  // selector anywhere else is a second, hidden place a mode's look is decided.
  if (!sources.has(file))
    tree.walk((node) => {
      const darkRule = node.type === "rule" && /\.dark(?![\w-])|data-theme=["']?dark/.test(node.selector);
      const darkMedia =
        node.type === "atrule" && node.name === "media" && /prefers-color-scheme:\s*dark/.test(node.params);
      if (darkRule || darkMedia)
        errors.push(
          `${file}:${node.source.start.line} ${darkRule ? node.selector : `@media ${node.params}`} is a dark-mode selector: put the light and dark values in a Lane additions token`,
        );
    });
  tree.walkDecls((d) => {
    if (sources.has(file)) return;
    const selector = d.parent.selector ?? "";
    const accessibility = /(?:srOnly|sr-only|visually-hidden)/i.test(selector);
    const mechanicalClip = accessibility && /^(?:width|height|margin)$/.test(d.prop) && /^-?1px$/.test(d.value);
    const mask = /mask/.test(d.prop);
    const dimensions = [...d.value.matchAll(length)].filter((m) => Number.parseFloat(m[0]) !== 0);
    const fixedType =
      /^(?:font-weight|line-height|letter-spacing)$/.test(d.prop) &&
      /^-?[.\d]+$/.test(d.value) &&
      !["0", "1"].includes(d.value);
    const fixedLayer =
      /^(?:z-index|stroke-width)$/.test(d.prop) && /^-?[.\d]+$/.test(d.value) && !["0", "1"].includes(d.value);
    const fixedOpacity = d.prop === "opacity" && /^-?[.\d]+$/.test(d.value) && !["0", "1"].includes(d.value);
    const fixedFont = d.prop === "font-family" && !/var\(|^(?:inherit|initial|unset|revert)$/.test(d.value);
    const namedPaint =
      /^(?:color|background-color|border-color|fill|stroke)$/.test(d.prop) &&
      /^[a-z]+$/i.test(d.value) &&
      !/^(?:transparent|currentColor|inherit|initial|unset|revert|none)$/i.test(d.value);
    // Component geometry/materials belong to their shared implementation. Semantic
    // Badge tone and row-density composition remain legitimate context decisions.
    const sharedControlToken =
      /^--(?:button-|input-|segment-|badge-(?:height|padding-|gap$|font-weight|sm-(?:height|padding|font|gap|icon-padding)|icon-padding))/.test(
        d.prop,
      );
    const ownsControlTokens = file === controlOwner || file.startsWith("src/components/arc/");
    if (sharedControlToken && !ownsControlTokens) {
      errors.push(
        `${file}:${d.source.start.line} shared control override ${d.prop}: update the shared component or theme mapping`,
      );
    }
    // The Supabase-era token files are retired: nothing may read their names again.
    if (/var\(\s*--sb-/.test(d.value))
      errors.push(`${file}:${d.source.start.line} ${d.prop} reads a retired --sb-* token: use the theme file's name`);
    if (
      (!mechanicalClip && dimensions.length) ||
      (!mask && paint.test(d.value)) ||
      fixedType ||
      fixedLayer ||
      fixedOpacity ||
      fixedFont ||
      namedPaint
    ) {
      errors.push(`${file}:${d.source.start.line} ${d.prop}: ${d.value}`);
    }
  });
  return errors;
}

// A search shell owns padding, focus and clear-button behavior in one place.
// Recreating it with token-valued CSS still bypasses that shared component.
export function auditSharedControls(source, file = "component.tsx") {
  if (file === "src/components/arc/search-field/search-field.tsx") return [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errors = [];
  const literal = (attribute) => {
    const value = attribute.initializer;
    if (!value) return undefined;
    if (ts.isStringLiteral(value)) return value.text;
    if (ts.isJsxExpression(value) && value.expression && ts.isStringLiteral(value.expression))
      return value.expression.text;
    return undefined;
  };
  function visit(node) {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText(tree) === "input") {
      const search = node.attributes.properties.some(
        (attribute) =>
          ts.isJsxAttribute(attribute) &&
          ((attribute.name.getText(tree) === "type" && literal(attribute) === "search") ||
            (attribute.name.getText(tree) === "role" && literal(attribute) === "searchbox")),
      );
      if (search)
        errors.push(
          `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1} search input must use Arc SearchField`,
        );
    }
    ts.forEachChild(node, visit);
  }
  visit(tree);
  return errors;
}

// Static JSX style values are also consumers. Measured geometry and MotionValues remain dynamic.
export function auditInlineStyles(source, file = "component.tsx") {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errors = [];
  function visit(node, inStyle = false) {
    if (ts.isJsxAttribute(node) && node.name.getText(tree) === "style") inStyle = true;
    if (
      ts.isPropertyAssignment(node) &&
      (inStyle ||
        /^(?:background(?:Color)?|color|border(?:Color|Radius|Width)?|boxShadow|font(?:Size|Weight|Family)|lineHeight|letterSpacing|padding\w*|margin\w*|gap|rowGap|columnGap|width|height|minWidth|maxWidth|minHeight|maxHeight)$/.test(
          node.name.getText(tree).replace(/['"]/g, ""),
        ))
    ) {
      const prop = node.name
        .getText(tree)
        .replace(/['"]/g, "")
        .replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      const value = node.initializer;
      const numeric =
        ts.isNumericLiteral(value) &&
        /^(?:padding|margin|gap|width|height|min-|max-|top|left|right|bottom|border|font-size)/.test(prop) &&
        Number(value.text) !== 0;
      const literal = (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) && value.text !== "";
      const numericType = ts.isNumericLiteral(value) && auditCss(`.inline { ${prop}: ${value.text} }`).length;
      if (numeric || numericType || (literal && auditCss(`.inline { ${prop}: ${value.text} }`).length)) {
        errors.push(
          `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1} inline ${prop}: ${value.getText(tree)}`,
        );
      }
    }
    ts.forEachChild(node, (child) => visit(child, inStyle));
  }
  visit(tree);
  return errors;
}

export function auditUtilityClasses(source, file = "component.tsx") {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errors = [];
  function visit(node, inClass = false) {
    if (ts.isJsxAttribute(node) && node.name.getText(tree) === "className") inClass = true;
    if (inClass && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) {
      for (const utility of node.text.split(/\s+/)) {
        const palette =
          /(?:^|:)(?:bg|text|border|ring|fill|stroke)-(?:blue|red|green|gray|zinc|neutral|slate|white|black|emerald|purple|violet|yellow|orange|indigo|pink|amber)(?:-|$)/.test(
            utility,
          );
        const arbitrary = /\[([^\]]+)\]/.exec(utility)?.[1];
        if (
          palette ||
          (arbitrary &&
            (paint.test(arbitrary) ||
              [...arbitrary.matchAll(length)].some((match) => Number.parseFloat(match[0]) !== 0)))
        ) {
          errors.push(
            `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1} ${utility}: use a semantic theme utility or token`,
          );
        }
      }
    }
    ts.forEachChild(node, (child) => visit(child, inClass));
  }
  visit(tree);
  return errors;
}

// Audit icon consumers, not SVG drawing coordinates. CSS supplies Lucide defaults and
// data-ui-icon sizing; named roles select a shared token instead of a one-off size.
export function auditIcons(source, file = "component.tsx") {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errors = [];
  const icons = new Set();
  const namespaces = new Set();
  const iconTypes = new Set();
  const propTypes = new Map();
  const declarations = [];
  const roles = new Set(["xs", "sm", "md", "lg", "xl", "2xl"]);
  const walk = (node, visit) => {
    visit(node);
    ts.forEachChild(node, (child) => walk(child, visit));
  };
  const strings = (node) => {
    const values = [];
    if (node)
      walk(node, (child) => {
        if (ts.isStringLiteral(child) || ts.isNoSubstitutionTemplateLiteral(child)) values.push(child.text);
      });
    return values;
  };
  for (const node of tree.statements) {
    if (!ts.isImportDeclaration(node) || node.moduleSpecifier.text !== "lucide-react") continue;
    const bindings = node.importClause?.namedBindings;
    if (bindings && ts.isNamespaceImport(bindings)) namespaces.add(bindings.name.text);
    if (bindings && ts.isNamedImports(bindings))
      for (const specifier of bindings.elements) {
        const original = (specifier.propertyName ?? specifier.name).text;
        if (original === "LucideIcon") iconTypes.add(specifier.name.text);
        else if (!specifier.isTypeOnly && !node.importClause.isTypeOnly && original !== "createLucideIcon")
          icons.add(specifier.name.text);
      }
  }
  for (const node of tree.statements) {
    if (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type))
      propTypes.set(node.name.text, node.type.members);
    if (ts.isInterfaceDeclaration(node)) propTypes.set(node.name.text, node.members);
  }
  const isIconType = (node) =>
    node &&
    ((ts.isTypeReferenceNode(node) && iconTypes.has(node.typeName.getText(tree))) ||
      (ts.isUnionTypeNode(node) && node.types.some(isIconType)));
  const membersOf = (node) =>
    node &&
    (ts.isTypeLiteralNode(node)
      ? node.members
      : ts.isTypeReferenceNode(node)
        ? propTypes.get(node.typeName.getText(tree))
        : undefined);
  walk(tree, (node) => {
    if (ts.isVariableDeclaration(node)) declarations.push(node);
    if ((ts.isVariableDeclaration(node) || ts.isParameter(node)) && isIconType(node.type) && ts.isIdentifier(node.name))
      icons.add(node.name.text);
    if (ts.isParameter(node) && ts.isObjectBindingPattern(node.name)) {
      for (const member of membersOf(node.type) ?? []) {
        if (!ts.isPropertySignature(member) || !isIconType(member.type)) continue;
        const binding = node.name.elements.find(
          (element) => (element.propertyName ?? element.name).getText(tree) === member.name.getText(tree),
        );
        if (binding && ts.isIdentifier(binding.name)) icons.add(binding.name.text);
      }
    }
  });
  // Follow local aliases and maps (const Icon = icons[state]) without requiring a
  // project-wide typecheck. `.icon` JSX members are the app's dynamic icon slots.
  const referencesIcon = (node) => {
    if (ts.isIdentifier(node)) return icons.has(node.text);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node))
      return referencesIcon(node.expression);
    if (ts.isConditionalExpression(node)) return referencesIcon(node.whenTrue) || referencesIcon(node.whenFalse);
    if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node))
      return referencesIcon(node.expression);
    if (ts.isArrayLiteralExpression(node)) return node.elements.some(referencesIcon);
    if (ts.isObjectLiteralExpression(node))
      return node.properties.some(
        (property) =>
          (ts.isPropertyAssignment(property) && referencesIcon(property.initializer)) ||
          (ts.isShorthandPropertyAssignment(property) && icons.has(property.name.text)),
      );
    return false;
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const declaration of declarations) {
      if (!ts.isIdentifier(declaration.name) || !declaration.initializer || icons.has(declaration.name.text)) continue;
      if (referencesIcon(declaration.initializer)) {
        icons.add(declaration.name.text);
        changed = true;
      }
    }
  }
  const fixedDimension = (value) => {
    if (!value) return false;
    if (ts.isJsxExpression(value)) return fixedDimension(value.expression);
    if (ts.isNumericLiteral(value)) return true;
    if (ts.isPrefixUnaryExpression(value)) return fixedDimension(value.operand);
    return (
      (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) &&
      /^-?(?:\d*\.)?\d+(?:px|rem|em|pt|vh|vw)?$/.test(value.text.trim())
    );
  };
  const fixedClass =
    /(?:^|:)!?(?:size|w|h|min-w|min-h|max-w|max-h)-(?:\d+(?:\.\d+)?|px|\[-?(?:\d*\.)?\d+(?:px|rem|em|pt|vh|vw)?\])!?$/;
  walk(tree, (node) => {
    if (!ts.isJsxOpeningElement(node) && !ts.isJsxSelfClosingElement(node)) return;
    const tag = node.tagName.getText(tree);
    const attributes = node.attributes.properties.filter(ts.isJsxAttribute);
    const marked = attributes.some((attribute) => attribute.name.getText(tree) === "data-ui-icon");
    if (
      !(
        tag === "svg" ||
        tag === "motion.svg" ||
        marked ||
        icons.has(tag) ||
        namespaces.has(tag.split(".")[0]) ||
        /\.icon$/.test(tag)
      )
    )
      return;
    for (const attribute of attributes) {
      const name = attribute.name.getText(tree);
      const fixedProp = /^(?:size|width|height)$/.test(name) && fixedDimension(attribute.initializer);
      const fixedClasses =
        name === "className" &&
        strings(attribute.initializer).some((value) =>
          value.split(/\s+/).some((className) => fixedClass.test(className)),
        );
      const invalidRole =
        name === "data-icon-size" && strings(attribute.initializer).some((value) => !roles.has(value));
      if (fixedProp || fixedClasses || invalidRole) {
        const line = tree.getLineAndCharacterOfPosition(attribute.getStart(tree)).line + 1;
        errors.push(
          `${file}:${line} icon ${tag} ${attribute.getText(tree)}: use shared icon tokens or a supported data-icon-size role`,
        );
      }
    }
  });
  return errors;
}

export function auditTree(root, policy = themePolicy()) {
  const errors = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith(".css"))
        errors.push(...auditCss(readFileSync(path, "utf8"), relative(root, path).replaceAll("\\", "/"), policy));
      else if (entry.name.endsWith(".tsx") && !/\.(?:test|spec|stories)\./.test(entry.name)) {
        const source = readFileSync(path, "utf8");
        const file = relative(root, path).replaceAll("\\", "/");
        errors.push(
          ...auditInlineStyles(source, file),
          ...auditUtilityClasses(source, file),
          ...auditIcons(source, file),
          ...auditSharedControls(source, file),
          ...auditMotionLiterals(source, file),
          ...auditKeyCaps(source, file),
        );
      } else if (entry.name.endsWith(".ts") && !/\.(?:test|spec|stories|d)\./.test(entry.name)) {
        const source = readFileSync(path, "utf8"),
          file = relative(root, path).replaceAll("\\", "/");
        errors.push(...auditInlineStyles(source, file), ...auditMotionLiterals(source, file));
      }
    }
  }
  for (const folder of ["src/app", "src/components", "src/styles"]) walk(join(root, folder));
  return errors;
}

/** Required references must have a CSS definition or an explicitly supplied runtime slot. */
export function auditTokenReferences(sources) {
  const defined = new Set();
  for (const source of Object.values(sources)) {
    for (const match of source.matchAll(/(--[\w-]+)(?:["']?\s*:|["']\s*,)/g)) defined.add(match[1]);
  }
  const errors = [];
  for (const [file, source] of Object.entries(sources)) {
    if (!file.endsWith(".css") || file === themeFiles.foundation) continue;
    postcss.parse(source).walkDecls((declaration) => {
      for (const match of declaration.value.matchAll(/var\(\s*(--[\w-]+)\s*\)/g)) {
        const name = match[1];
        if (!defined.has(name) && !/^--(?:radix|tw)-/.test(name))
          errors.push(`${file}:${declaration.source.start.line} ${name} has no definition or runtime provider`);
      }
    });
  }
  return errors;
}

// The one-theme-file contract (#87, #90). Paths are parameters so fixtures can point the
// same rules at their own files.

// Known places the one-theme-file rule does not reach, recorded so the check is honest.
export const themeExemptions = [
  {
    arcSlot: "--icon-size",
    reason: "Arc's per-slot icon variable: each slot points it at a theme icon size; it has no value of its own",
  },
];

// Everything after this comment is Lane's half; everything before it is the tweakcn paste.
export const laneAdditionsMarker = "Lane additions";

// Splits the theme file at the marker. Returns null when the marker is gone, so a careless
// re-paste that wipes Lane's half is caught.
function splitTheme(css, file) {
  const tree = postcss.parse(css, { from: file });
  const marker = tree.nodes.findIndex((node) => node.type === "comment" && node.text.startsWith(laneAdditionsMarker));
  if (marker === -1) return null;
  return { tree, tweakcn: tree.nodes.slice(0, marker), additions: tree.nodes.slice(marker + 1) };
}

const darkScope = /\.dark\b|\[data-theme=["']?dark/;
const colourLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(|(?<![\w-])(?:black|white)\b(?!-)/i;
// A colour function whose colour channels are only var() references (hsl(var(--edge) / .1))
// follows those references, so it is not a literal; its alpha may still be a number.
const referencedColour = /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*(?:var\(--[\w-]+\)\s*)+(?=[/)])/gi;
const hasColourLiteral = (value) => colourLiteral.test(value.replace(referencedColour, "var-colour("));

// A literal colour in Lane additions is assumed to change between light and dark, so it
// needs both values even when they match; otherwise dark mode silently falls back to light.
// Expressions over tweakcn slots (var(), color-mix of a slot) inherit their mode from the slot.
export function auditThemeFile(css, file = themeFiles.theme) {
  const theme = splitTheme(css, file);
  if (!theme)
    return [`${file} has no /* ${laneAdditionsMarker} */ marker: restore Lane's half below the tweakcn paste`];
  const errors = [];
  // A re-paste replaces the tweakcn half wholesale; an addition sharing one of its names
  // (its @theme inline keys included) would silently fight it.
  const tweakcnNames = new Set();
  for (const node of theme.tweakcn)
    node.walkDecls?.((d) => {
      if (d.prop.startsWith("--")) tweakcnNames.add(d.prop);
    });
  for (const node of theme.additions)
    node.walkDecls?.((d) => {
      if (tweakcnNames.has(d.prop))
        errors.push(
          `${file}:${d.source.start.line} ${d.prop} is a name tweakcn exports: give the Lane addition its own name and point consumers at it in the bridge`,
        );
    });
  const light = new Map();
  const dark = new Map();
  for (const node of theme.additions)
    node.walkDecls?.((d) => {
      if (!d.prop.startsWith("--") || insideTheme(d)) return;
      const scope = d.parent.type === "rule" && darkScope.test(d.parent.selector) ? dark : light;
      if (!scope.has(d.prop)) scope.set(d.prop, d);
    });
  for (const [name, d] of light)
    if (!dark.has(name) && hasColourLiteral(d.value)) {
      errors.push(
        `${file}:${d.source.start.line} ${name} has a light colour but no dark value: add it to the Lane additions .dark block`,
      );
    }
  for (const [name, d] of dark)
    if (!light.has(name)) {
      errors.push(
        `${file}:${d.source.start.line} ${name} has a dark value but no light value: add it to the Lane additions :root block`,
      );
    }
  return errors;
}

// Custom properties that reach the page. Tailwind's `@theme inline` keys only shape utility
// classes and emit no property, so they do not count as defined.
const insideTheme = (node) => {
  for (let p = node.parent; p; p = p.parent) if (p.type === "atrule" && p.name === "theme") return true;
  return false;
};
const declaredNames = (tree) => {
  const names = new Set();
  tree.walkDecls((d) => {
    if (d.prop.startsWith("--") && !insideTheme(d)) names.add(d.prop);
  });
  return names;
};
const modeScope = /\.dark\b|data-theme|prefers-color-scheme/;

// The bridge is plumbing: `--hook: var(--name);` and nothing else, so values live in one
// file and the path from theme to screen is one hop. Anything that changes between light
// and dark belongs in Lane additions, never in a bridge selector.
export function auditBridge(css, themeCss, file = themeFiles.bridge) {
  const errors = [];
  const defined = themeCss === null ? null : declaredNames(postcss.parse(themeCss));
  const modeRules = new Set();
  const tree = postcss.parse(css, { from: file });
  tree.walkRules((rule) => {
    const atRule = rule.parent?.type === "atrule" ? `${rule.parent.name} ${rule.parent.params}` : "";
    if (modeScope.test(rule.selector) || modeScope.test(atRule)) {
      modeRules.add(rule);
      errors.push(
        `${file}:${rule.source.start.line} ${rule.selector} is a mode-specific selector: put light and dark values in Lane additions`,
      );
    }
  });
  tree.walkDecls((d) => {
    if (modeRules.has(d.parent)) return;
    const rename = d.value.trim().match(/^var\((--[a-z0-9-]+)\)$/i);
    if (!rename)
      errors.push(
        `${file}:${d.source.start.line} ${d.prop}: ${d.value} is a value, not a rename: move it to the theme file`,
      );
    else if (defined && !defined.has(rename[1]))
      errors.push(`${file}:${d.source.start.line} ${d.prop} reads ${rename[1]}, which the theme file does not define`);
  });
  return errors;
}

// Arc's own values sit in a lower cascade layer; they can only paint where Lane leaves an
// Arc name undefined. Every name Arc declares must therefore be defined by the theme or bridge.
export function auditArcCoverage(foundationCss, themeCss, bridgeCss, file = themeFiles.foundation) {
  const defined = new Set([
    ...declaredNames(postcss.parse(themeCss ?? "")),
    ...declaredNames(postcss.parse(bridgeCss ?? "")),
  ]);
  const slots = new Set(themeExemptions.filter((exemption) => exemption.arcSlot).map((exemption) => exemption.arcSlot));
  const reported = new Set();
  const errors = [];
  postcss.parse(foundationCss, { from: file }).walkDecls((d) => {
    if (!d.prop.startsWith("--") || defined.has(d.prop) || slots.has(d.prop) || reported.has(d.prop)) return;
    reported.add(d.prop);
    errors.push(
      `${file}:${d.source.start.line} ${d.prop} is not defined by the theme file or bridge, so Arc's default can paint`,
    );
  });
  return errors;
}

// #262: one motion scale. Motion (the JavaScript animation library) cannot read CSS variables, so
// `motionTokens` restates the theme's motion scale in seconds. This rule keeps the two equal: every
// duration and ease names a theme.css `--duration-*` / `--ease-*` value and matches it, and every
// spring has bounce 0 and settles on a theme duration. Stagger steps and blur radii also
// match their canonical Lane CSS tokens.
export const motionPresetsFile = "src/components/arc/motion-tokens.ts";

const kebab = (name) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const near = (a, b) => Math.abs(a - b) < 1e-9;

// The light :root motion values of the theme, with var() references followed.
function themeMotion(themeCss) {
  const values = new Map();
  postcss.parse(themeCss).walkDecls((d) => {
    if (
      !/^--(?:lane-)?(?:duration|ease)-/.test(d.prop) ||
      insideTheme(d) ||
      d.parent.type !== "rule" ||
      darkScope.test(d.parent.selector)
    )
      return;
    values.set(d.prop.replace("--lane-", "--"), d.value.trim().replaceAll("--lane-", "--"));
  });
  const resolve = (name, seen = new Set()) => {
    const value = values.get(name);
    if (value === undefined || seen.has(name)) return undefined;
    seen.add(name);
    const ref = value.match(/^var\((--[\w-]+)\)$/);
    return ref ? resolve(ref[1], seen) : value;
  };
  const seconds = (value) => {
    const match = value?.match(/^(-?(?:\d*\.)?\d+)(ms|s)$/);
    return match ? Number(match[1]) / (match[2] === "ms" ? 1000 : 1) : undefined;
  };
  const bezier = (value) => {
    const match = value?.match(/^cubic-bezier\(([^)]*)\)$/);
    return match ? match[1].split(",").map(Number) : undefined;
  };
  const durations = new Map();
  const eases = new Map();
  for (const name of values.keys()) {
    if (name.startsWith("--duration-")) {
      const value = seconds(resolve(name));
      if (value !== undefined) durations.set(name, value);
    } else {
      const value = bezier(resolve(name));
      if (value) eases.set(name, value);
    }
  }
  return { durations, eases };
}

// A literal object expression as a plain value, with the line each key was written on.
function literalValue(node, tree) {
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node))
    node = node.expression;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return -Number(node.operand.text);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((element) => literalValue(element, tree));
  if (ts.isObjectLiteralExpression(node)) {
    const value = {};
    const lines = {};
    for (const property of node.properties) {
      if (!ts.isPropertyAssignment(property)) continue;
      const key = property.name.getText(tree).replace(/['"]/g, "");
      value[key] = literalValue(property.initializer, tree);
      lines[key] = tree.getLineAndCharacterOfPosition(property.getStart(tree)).line + 1;
    }
    Object.defineProperty(value, "__lines", { value: lines });
    return value;
  }
  return undefined;
}

export function auditMotionPresets(source, themeCss, file = motionPresetsFile) {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let presets;
  tree.forEachChild(function find(node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(tree) === "motionTokens" && node.initializer)
      presets = literalValue(node.initializer, tree);
    else node.forEachChild(find);
  });
  if (!presets || typeof presets !== "object")
    return [`${file} has no motionTokens object: the JavaScript motion presets live there`];
  const { durations, eases } = themeMotion(themeCss);
  const details = new Map();
  postcss.parse(themeCss).walkDecls((d) => {
    if (/^--lane-(?:stagger|blur)-/.test(d.prop)) details.set(d.prop, d.value);
  });
  const scale = [...durations.values()];
  const errors = [];
  const at = (group, key) => `${file}:${group.__lines?.[key] ?? 1}`;
  for (const kind of ["stagger", "blur"])
    for (const [key, value] of Object.entries(presets[kind] ?? {})) {
      const name = `--lane-${kind}-${key}`;
      const match = details.get(name)?.match(/^([\d.]+)(ms|s|px)$/);
      const expected = match ? Number(match[1]) / (match[2] === "ms" ? 1000 : 1) : undefined;
      if (expected === undefined || !near(value, expected))
        errors.push(`${at(presets[kind], key)} ${kind}.${key} must match ${name} in theme.css`);
    }
  const durationGroup = presets.duration ?? {};
  for (const [key, value] of Object.entries(durationGroup)) {
    const name = `--duration-${kebab(key)}`;
    if (!durations.has(name))
      errors.push(
        `${at(durationGroup, key)} duration.${key} has no ${name} in theme.css: use a duration the theme defines`,
      );
    else if (!near(value, durations.get(name)))
      errors.push(
        `${at(durationGroup, key)} duration.${key} is ${value}s, but theme.css ${name} is ${durations.get(name)}s`,
      );
  }
  const easeGroup = presets.ease ?? {};
  for (const [key, value] of Object.entries(easeGroup)) {
    const name = `--ease-${kebab(key)}`;
    const theme = eases.get(name);
    if (!theme)
      errors.push(`${at(easeGroup, key)} ease.${key} has no ${name} in theme.css: use an ease the theme defines`);
    else if (!Array.isArray(value) || value.length !== 4 || value.some((number, index) => !near(number, theme[index])))
      errors.push(
        `${at(easeGroup, key)} ease.${key} is [${value}], but theme.css ${name} is cubic-bezier(${theme.join(", ")})`,
      );
  }
  const springGroup = presets.spring ?? {};
  for (const [key, spring] of Object.entries(springGroup)) {
    const where = at(springGroup, key);
    if (["stiffness", "damping", "mass"].some((prop) => prop in spring))
      errors.push(`${where} spring.${key} sets stiffness/damping: write it as visualDuration with bounce 0`);
    else if (spring.bounce !== 0)
      errors.push(
        `${where} spring.${key} has bounce ${spring.bounce ?? "unset (Motion's default bounces)"}: every spring has bounce 0`,
      );
    else if (!scale.some((value) => near(value, spring.visualDuration)))
      errors.push(
        `${where} spring.${key} has visualDuration ${spring.visualDuration}, which is not a theme.css duration`,
      );
  }
  return errors;
}

// Motion values written straight into a component bypass the scale above. Seconds-scale numbers on
// Motion's timing keys, any bounce, and physical springs fail. Lifetimes and interaction delays
// (a toast that stays 10s, a tooltip that waits 600ms) are 2 or more and are not motion.
const motionTimingKeys = new Set([
  "duration",
  "delay",
  "visualDuration",
  "delayChildren",
  "staggerChildren",
  "repeatDelay",
]);
export function auditMotionLiterals(source, file = "component.tsx") {
  if (file.endsWith(motionPresetsFile) || file.endsWith("/motion-tokens.ts")) return [];
  if (
    !/\b(?:duration|delay|visualDuration|delayChildren|staggerChildren|repeatDelay|bounce|stiffness|damping)\s*:/.test(
      source,
    )
  )
    return [];
  const tree = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const errors = [];
  const line = (node) => tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1;
  const numbers = (node) => {
    const found = [];
    // A literal factor on a token (motionTokens.duration.fast * .75) is derived, like calc() in CSS.
    const factor = (child) =>
      ts.isBinaryExpression(child.parent) &&
      [ts.SyntaxKind.AsteriskToken, ts.SyntaxKind.SlashToken].includes(child.parent.operatorToken.kind) &&
      ![child.parent.left, child.parent.right].every((side) => ts.isNumericLiteral(side));
    const visit = (child) => {
      if (ts.isNumericLiteral(child)) {
        if (!factor(child)) found.push(Number(child.text));
      } else if (!ts.isFunctionLike(child)) child.forEachChild(visit);
    };
    visit(node);
    return found;
  };
  const visit = (node) => {
    if (ts.isObjectLiteralExpression(node)) {
      const names = node.properties
        .filter(ts.isPropertyAssignment)
        .map((property) => property.name.getText(tree).replace(/['"]/g, ""));
      if (names.some((name) => name === "stiffness" || name === "damping" || name === "mass"))
        errors.push(`${file}:${line(node)} a stiffness/damping spring: use a motionTokens.spring preset (bounce 0)`);
      for (const property of node.properties) {
        if (!ts.isPropertyAssignment(property)) continue;
        const name = property.name.getText(tree).replace(/['"]/g, "");
        const values = numbers(property.initializer);
        if (name === "bounce" && values.some((value) => value !== 0))
          errors.push(
            `${file}:${line(property)} bounce ${property.initializer.getText(tree)}: every spring has bounce 0`,
          );
        if (motionTimingKeys.has(name) && values.some((value) => value > 0 && value < 2))
          errors.push(
            `${file}:${line(property)} ${name}: ${property.initializer.getText(tree)} is a motion literal: use motionTokens (theme.css's motion scale)`,
          );
      }
    }
    node.forEachChild(visit);
  };
  visit(tree);
  return errors;
}

// #262 (polish bar §9): one key cap. Product code, and the Arc components installed into Lane, draw keys
// with KeyCap (Arc's ShortcutKbd); a raw <kbd> anywhere but the key cap's own source is a hand-drawn style.
export const keyCapFile = "src/components/keyboard/key-caps.tsx";
const keyCapSource = "src/components/arc/shortcut-recorder/";
export function auditKeyCaps(source, file = "component.tsx") {
  if (file.startsWith(keyCapSource) || file === keyCapFile || !source.includes("<kbd")) return [];
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const errors = [];
  const visit = (node) => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getText(tree) === "kbd") {
      errors.push(
        `${file}:${tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1} <kbd> drawn by hand: use KeyCap from ${keyCapFile}`,
      );
    }
    node.forEachChild(visit);
  };
  visit(tree);
  return errors;
}

// Text-on-surface pairs tweakcn exports, plus avatar initials (--foreground) on Lane's avatar
// tones. Nikhil may keep a pair below AA on purpose, so these are warnings for him, never failures.
export const contrastPairs = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["muted-foreground", "background"],
  ["muted-foreground", "muted"],
  ["accent-foreground", "accent"],
  ["destructive-foreground", "destructive"],
  ["sidebar-foreground", "sidebar"],
  ["sidebar-primary-foreground", "sidebar-primary"],
  ["sidebar-accent-foreground", "sidebar-accent"],
  ...["blue", "green", "violet", "amber", "coral", "slate"].map((tone) => ["foreground", `avatar-tone-${tone}`]),
];
export const minimumContrast = 4.5;

// Linear-light sRGB of an opaque colour literal, or null for anything else (see-through,
// color-mix, unknown syntax): those pairs are skipped rather than guessed.
function linearRgb(value) {
  const colour = parseColour(value);
  return colour && colour.alpha >= 1 ? colour.linear : null;
}

// Reads tweakcn's light and dark slots the way the browser would: dark falls back to light,
// and var() references are followed within the same mode.
export function contrastReport(themeCss, file = themeFiles.theme) {
  const light = new Map();
  const dark = new Map();
  postcss.parse(themeCss, { from: file }).walkDecls((d) => {
    if (!d.prop.startsWith("--") || insideTheme(d) || d.parent.type !== "rule") return;
    if (darkScope.test(d.parent.selector)) dark.set(d.prop, d.value);
    else if (d.parent.selector === ":root") light.set(d.prop, d.value);
  });
  const resolve = (mode, name, seen = new Set()) => {
    if (seen.has(name)) return null;
    seen.add(name);
    const laneName = name.replace(/^--(?!lane-)/, "--lane-");
    const value =
      (mode === "dark" ? (dark.get(name) ?? dark.get(laneName)) : undefined) ?? light.get(name) ?? light.get(laneName);
    if (value === undefined) return null;
    const ref = value.trim().match(/^var\((--[\w-]+)\)$/);
    return ref ? resolve(mode, ref[1], seen) : linearRgb(value);
  };
  const warnings = [];
  for (const mode of ["light", "dark"])
    for (const [text, surface] of contrastPairs) {
      const ink = resolve(mode, `--${text}`);
      const paper = resolve(mode, `--${surface}`);
      if (!ink || !paper) continue;
      const [high, low] = [luminance(ink), luminance(paper)].sort((x, y) => y - x);
      const ratio = (high + 0.05) / (low + 0.05);
      if (ratio < minimumContrast)
        warnings.push(
          `${file} ${mode}: --${text} on --${surface} is ${ratio.toFixed(2)}:1, below ${minimumContrast}:1`,
        );
    }
  return warnings;
}

export function auditThemeContract(root, files = themeFiles) {
  // Arc's foundation stays byte-identical and is locked by arc-source-check; it loads in a
  // lower cascade layer, and the coverage rule proves none of its values can paint.
  const errors = auditTree(root, themePolicy(files));
  const read = (file) => (existsSync(join(root, file)) ? readFileSync(join(root, file), "utf8") : null);
  const theme = read(files.theme);
  if (theme === null) errors.push(`${files.theme} is missing: it is the only place visual values may be written`);
  else errors.push(...auditThemeFile(theme, files.theme));
  const bridge = read(files.bridge);
  if (bridge === null)
    errors.push(`${files.bridge} is missing: Arc and Lane names need their renames onto the theme file`);
  else errors.push(...auditBridge(bridge, theme, files.bridge));
  const foundation = read(files.foundation);
  if (foundation === null) errors.push(`${files.foundation} is missing: the Arc coverage rule needs Arc's foundation`);
  else if (theme !== null) errors.push(...auditArcCoverage(foundation, theme, bridge, files.foundation));
  const motionPresets = read(motionPresetsFile);
  if (motionPresets === null)
    errors.push(`${motionPresetsFile} is missing: the JavaScript motion presets on the theme's scale live there`);
  else if (theme !== null) errors.push(...auditMotionPresets(motionPresets, theme, motionPresetsFile));
  for (const exemption of themeExemptions)
    if (exemption.file && !existsSync(join(root, exemption.file))) {
      errors.push(`${exemption.file} no longer exists: remove its recorded exemption from token-contract.mjs`);
    }
  const warnings = theme === null ? [] : contrastReport(theme, files.theme);
  return { errors, warnings, exemptions: themeExemptions };
}

// Runs the one-theme-file contract on the repo (or `--root <dir>`).
function runThemeCheck(argv) {
  const rootFlag = argv.indexOf("--root");
  const root = rootFlag === -1 ? resolve(import.meta.dirname, "../..") : resolve(argv[rootFlag + 1]);
  const { errors, warnings, exemptions } = auditThemeContract(root);
  if (warnings.length) console.warn(`Contrast warnings (${warnings.length}, not failures):\n${warnings.join("\n")}`);
  console.log(
    `Recorded exemptions:\n${exemptions.map((exemption) => `${exemption.file ?? exemption.arcSlot}: ${exemption.reason}`).join("\n")}`,
  );
  if (errors.length) {
    console.error(`Theme contract failed (${errors.length}):\n${errors.join("\n")}`);
    process.exitCode = 1;
  } else
    console.log(
      "Theme contract passed: visual values live only in the theme file; CSS, inline styles, icons and search controls use shared sources.",
    );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) runThemeCheck(process.argv);
