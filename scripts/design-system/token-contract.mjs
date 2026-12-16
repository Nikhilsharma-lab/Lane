import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve, relative, join } from "node:path";
import { pathToFileURL } from "node:url";
import { auditCss, themeFiles, themePolicy } from "./token-contract-css.mjs";
import { auditInlineStyles, auditKeyCaps, auditSharedControls, auditUtilityClasses } from "./token-contract-jsx.mjs";
import { auditIcons } from "./token-contract-icons.mjs";
import {
  auditArcCoverage,
  auditBridge,
  auditRetiredNames,
  auditThemeFile,
  themeExemptions,
} from "./token-contract-theme.mjs";
import { auditMotionLiterals, auditMotionPresets, motionPresetsFile } from "./token-contract-motion.mjs";
import { contrastReport } from "./token-contract-contrast.mjs";

export function auditTree(root, policy = themePolicy()) {
  const errors = [];
  function walk(dir) {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      if (/\.(?:css|tsx?)$/.test(entry.name) && !/\.(?:test|spec|stories|d)\./.test(entry.name))
        errors.push(...auditRetiredNames(readFileSync(path, "utf8"), relative(root, path).replaceAll("\\", "/")));
      if (entry.name.endsWith(".css"))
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
      errors.push(`${exemption.file} no longer exists: remove its recorded exemption from token-contract-theme.mjs`);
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
