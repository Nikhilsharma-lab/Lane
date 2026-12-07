import postcss from "postcss";

// Source definitions are audited separately by provenance. Consumers have no blanket vendor exemption.
// A policy names where values may be written and which file owns shared control tokens. The one theme
// file (#87) is the only place values live; Arc's foundation is locked by arc-source-check and loads in
// a lower cascade layer; the bridge is policed by auditBridge instead, so a value there is reported once.
export const themeFiles = {
  theme: "src/styles/theme.css",
  bridge: "src/styles/theme-bridge.css",
  foundation: "src/components/arc/foundation.css",
};
export const themePolicy = (files = themeFiles) => ({
  sources: new Set([files.theme, files.foundation, files.bridge]),
  controlOwner: files.bridge,
});
export const length = /(?<![\w-])-?(?:\d*\.)?\d+(?:px|rem|em|ms|s|pt|ch|ex|cap|lh|rlh)\b/gi;
export const paint =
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
