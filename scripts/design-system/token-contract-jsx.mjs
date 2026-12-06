import ts from "typescript";
import { auditCss, length, paint } from "./token-contract-css.mjs";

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
