import ts from "typescript";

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
