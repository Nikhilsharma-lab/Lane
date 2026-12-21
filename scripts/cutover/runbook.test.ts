// #414: the cutover runbook (docs/operations/better-auth-cutover.md) quotes the kit exactly. Every kit command it
// gives is one the kit takes, with the environments and options it takes, and every pass, stop or failure line it
// quotes is one the kit prints. When the kit's words change, this fails until the runbook says the same.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OWNER_CHECK } from "./rollback.mts";

const KIT = __dirname;
const ROOT = path.resolve(KIT, "../..");
const RUNBOOK = readFileSync(path.join(ROOT, "docs/operations/better-auth-cutover.md"), "utf8");
const ENVIRONMENTS = ["staging", "production", "rehearsal", "<env>"];

/** What the kit says it takes: with no subcommand it refuses, touching nothing, and prints one usage line per subcommand. */
function kitUsage(): Map<string, string> {
  const run = spawnSync(process.execPath, [path.join(KIT, "kit.mts")], {
    encoding: "utf8",
    env: { PATH: process.env.PATH, NODE_ENV: process.env.NODE_ENV },
  });
  expect(run.status).toBe(2);
  const lines = run.stderr
    .split("\n")
    .filter((line) => line.startsWith("  "))
    .map((line) => line.trim());
  return new Map(lines.map((line) => [line.split(" ")[0], line]));
}

/** The kit's commands as the runbook gives them: each `node scripts/cutover/kit.mts …` inside code, except the shape. */
function runbookCommands(): string[][] {
  const commands = [...RUNBOOK.matchAll(/node scripts\/cutover\/kit\.mts ([^`\n]+)/g)].map((match) => match[1].trim());
  return commands.map((command) => command.split(/\s+/)).filter(([name]) => name !== "<subcommand>");
}

/** Every inline code span in the runbook that is a line the kit prints: a verdict, a STOP or a FAILED line. */
function quotedKitLines(): string[] {
  const spans = [...RUNBOOK.matchAll(/`([^`\n]+)`/g)].map((match) => match[1]);
  return spans.filter((span) => /^(STOP|FAILED): /.test(span) || /^[A-Z][a-z]+(?: [a-z]+)?: (ok|stop)\. /.test(span));
}

type Template = Readonly<{ file: string; text: string; pattern: RegExp; literal: number }>;

/** Reads one template literal from `source` at `start` (a backtick); gives back its parts and where it ends. */
function readTemplate(source: string, start: number): { parts: (string | null)[]; end: number } {
  const parts: (string | null)[] = [""];
  let index = start + 1;
  while (index < source.length && source[index] !== "`") {
    if (source[index] === "\\") {
      parts[parts.length - 1] += source[index + 1];
      index += 2;
    } else if (source.startsWith("${", index)) {
      let depth = 1;
      index += 2;
      while (depth > 0 && index < source.length) {
        if (source[index] === "`") index = readTemplate(source, index).end;
        else if (source[index] === "{") depth++;
        else if (source[index] === "}") depth--;
        index++;
      }
      parts.push(null, "");
    } else parts[parts.length - 1] += source[index++];
  }
  return { parts, end: index };
}

/** Every string the kit's code holds (comments left out), with each `${…}` standing for any text. */
function kitTemplates(): Template[] {
  const files = readdirSync(KIT, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".mts"));
  const templates: Template[] = [];
  for (const file of files) {
    const code = readFileSync(path.join(KIT, file), "utf8")
      .split("\n")
      .filter((line) => !/^\s*(\/\/|\/\*|\*)/.test(line))
      .join("\n");
    const found: (string | null)[][] = [];
    for (let index = 0; index < code.length; index++) {
      if (code[index] !== "`") continue;
      const { parts, end } = readTemplate(code, index);
      found.push(parts);
      index = end;
    }
    for (const match of code.matchAll(/"((?:[^"\\\n]|\\.)*)"/g)) found.push([match[1]]);
    for (const parts of found) {
      const literal = parts.filter((part): part is string => part !== null).join("");
      const source = parts
        .map((part) => (part === null ? "(.+?)" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
        .join("");
      templates.push({
        file,
        text: parts.map((part) => part ?? "${…}").join(""),
        pattern: new RegExp(`^${source}$`),
        literal: literal.length,
      });
    }
  }
  return templates;
}

const TEMPLATES = kitTemplates();

/**
 * The kit string a quoted line is, if any. A STOP or FAILED line is either one string, or the prefix added to a
 * string of its own (a problem a check gave back, an error's message). Strings that are mostly `${…}` don't count.
 */
function printedBy(quote: string): Template | undefined {
  const body = quote.replace(/^(STOP|FAILED): /, "");
  return TEMPLATES.find((template) =>
    [quote, body].some(
      (line) => template.literal >= 12 && template.literal >= line.length * 0.4 && template.pattern.test(line),
    ),
  );
}

describe("the cutover runbook gives the kit's commands as the kit takes them", () => {
  const usage = kitUsage();

  it("names only subcommands the kit has, with the environments and options each takes", () => {
    const commands = runbookCommands();
    expect(commands.length).toBeGreaterThan(10);
    for (const [name, ...rest] of commands) {
      const line = usage.get(name);
      expect(line, `the kit has no subcommand ${name}`).toBeDefined();
      const environments: string[] = [];
      for (let index = 0; index < rest.length; index++) {
        if (rest[index].startsWith("--")) {
          expect(
            ["--dir", ...(line!.includes("--folder") ? ["--folder"] : [])],
            `${name} doesn't take ${rest[index]}`,
          ).toContain(rest[index]);
          index++;
        } else environments.push(rest[index]);
      }
      const expected = name === "schema-diff" ? ["staging", "production"] : undefined;
      if (expected) expect(environments).toEqual(expected);
      else expect(environments, `${name} ${rest.join(" ")}`).toHaveLength(1);
      for (const environment of environments) expect(ENVIRONMENTS).toContain(environment);
    }
  });

  it("gives every subcommand the kit has", () => {
    const named = new Set(runbookCommands().map(([name]) => name));
    expect([...usage.keys()].filter((name) => !named.has(name))).toEqual([]);
  });
});

describe("the cutover runbook's 3.10 check", () => {
  it("is the query rehearse's rollback drill runs as the copy's owner, word for word, and only reads", () => {
    expect(RUNBOOK).toContain(`\`\`\`sql\n${OWNER_CHECK}\n\`\`\``);
    expect(OWNER_CHECK).toMatch(/^select /);
    expect(OWNER_CHECK).not.toMatch(
      /\b(insert|update|delete|alter|drop|create|truncate|grant|revoke|set_config|set)\b/i,
    );
  });
});

/** Every inline code span in the runbook as the kit would print it: without its STOP or FAILED prefix, and a stage's line without its ": ok". */
const RUNBOOK_SPANS = [...RUNBOOK.matchAll(/`([^`\n]+)`/g)].flatMap((match) => {
  const line = match[1].replace(/^(STOP|FAILED): /, "");
  return [line, line.replace(/: ok$/, "")];
});

/**
 * Every line #516 added to or changed in what the kit prints, as the kit's code holds it (`${…}` for each value). Each
 * must still be a string in the kit and be quoted in the runbook, so a change to any of them fails here until the
 * runbook says the same. Some name neither 0056 nor anything the 0056 filter below would find.
 */
const ADDED_BY_516 = [
  "profiles.avatar_url holds a value in ${…} row(s). 0056 drops the column only when every value is null or blank.",
  "Apply: stop. 0056 didn't run. Nothing was changed.",
  "The latest export of ${…} (${…}) hasn't passed a rehearsal with this ${…}. Run rehearse ${…} first.",
  "Applying 0056 to ${…} (rehearsed on ${…}).",
  "psql finished, but profiles still has avatar_url.",
  "Apply: ok. ${…} is at 0056. Next: state ${…}.",
  "The export already has 0056.",
  "0056 ran, but the copy still has profiles.avatar_url.",
  "Apply 0056 to the copy",
  // #544 widened it from "0055 or 0056", its part 4 to 0061, #630 to 0064, #661 to 0065, and #668 to 0066.
  "Rehearse: stop. Nothing outside the throwaway copy was touched. Don't apply any of 0055–0066 until a rehearsal passes.",
  "Rehearse: ok. Every count and checksum matched ${…}, the rollback drill emptied the copy and restored it to match again, and the copy reached ${…}. The copy and its folder are dropped.",
  "${…} is at 0056, and the Clerk rollback ended with 0056: the Clerk build can't run on this schema. Fix forward.",
  "${…} stopped at its first error and was rolled back, so the database is as it was. ${…}",
  "Latest migration: ${…}",
];

/**
 * Every line #544 added to what `apply` and `rehearse` print for 0057–0061 (#516's "already at 0056" became 0060's,
 * then 0061's in part 4, then the last migration's for #630).
 */
const ADDED_BY_544 = [
  "0057 changes no rows. Its unique (id, request_id) builds an index over request_attachments' ${…} row(s).",
  "0060 would archive ${…} starter metric(s) that no Request uses and no one renamed, in ${…} workspace(s).",
  "0061 changes no rows. Once it has run, a build before #523 can't pick up a Request: roll the deployment back only to #523's build or later.",
  "Applying ${…} to ${…} (rehearsed on ${…}).",
  "Apply: ok. ${…} is at ${…}. Next: ${…}.",
  "${…} is already at ${…}. Nothing was changed.",
  "Apply: stop. 0057 didn't run. Nothing was changed.",
  "Apply: stop. 0058 didn't run. Nothing was changed.",
  "Apply: stop. 0059 didn't run. Nothing was changed.",
  "Apply: stop. 0060 didn't run. Nothing was changed.",
  "Apply: stop. 0061 didn't run. Nothing was changed.",
  "psql finished, but ${…} doesn't have what ${…} adds.",
  "0060 no longer selects its starter metrics as the kit reads them. Nothing was applied.",
  // rehearse, which applies 0057–0061 to its copy so apply can trust them.
  "Apply ${…} to the copy",
  "The export already has ${…}.",
  "${…} ran, but the copy doesn't have what it adds.",
];

/** Every line #630's 0062–0064 added to what `apply` prints. */
const ADDED_BY_630 = [
  "0062 subscribes, once, the people already on each of ${…} Request(s): the Requester, a Guest submitter, whoever picked it up, member Reviewers and commenters.",
  "0064 keeps each saved Where: ${…} Email, ${…} Slack, ${…} Off. Off now sends nothing, Result due included, and returns to Email when switched back on.",
  "Apply: stop. 0062 didn't run. Nothing was changed.",
  "Apply: stop. 0063 didn't run. Nothing was changed.",
  "Apply: stop. 0064 didn't run. Nothing was changed.",
];

/** The line #661's 0065 added to what `apply` prints. */
const ADDED_BY_661 = ["Apply: stop. 0065 didn't run. Nothing was changed."];

/** Every line #668's 0066 added to what `apply` prints. */
const ADDED_BY_668 = [
  "0066 deletes no rows. Guest rows left, which stop it at anything but 0: ${…} Guest submission(s), ${…} Guest member(s), ${…} Guest invitation(s).",
  "Once 0066 has run, a build before #664 can't run on the schema: roll the deployment back only to #664's build or later.",
  "Apply: stop. 0066 didn't run. Nothing was changed.",
];

describe("the cutover runbook quotes only lines the kit prints", () => {
  it.each([
    ["#516", ADDED_BY_516],
    ["#544", ADDED_BY_544],
    ["#630", ADDED_BY_630],
    ["#661", ADDED_BY_661],
    ["#668", ADDED_BY_668],
  ])("quotes every line %s added to what the kit prints, as the kit prints it", (_, added) => {
    const inKit = new Set(TEMPLATES.map((template) => template.text));
    expect(added.filter((line) => !inKit.has(line))).toEqual([]);
    expect(
      TEMPLATES.filter((template) => added.includes(template.text))
        .filter((template) => !RUNBOOK_SPANS.some((span) => template.pattern.test(span)))
        .map((template) => `${template.file}: ${template.text}`),
    ).toEqual([]);
  });

  it("finds each quoted pass, stop or failure line among the kit's own strings", () => {
    const quotes = quotedKitLines();
    expect(quotes.length).toBeGreaterThan(20);
    expect(quotes.filter((quote) => !printedBy(quote))).toEqual([]);
  });

  // #516: every line the kit prints about 0056 (a verdict, a STOP or FAILED line, a stage, a rerun note) is copied
  // into the runbook, so the runbook's increment 7 section says exactly what Nikhil will see.
  it("quotes every line the kit prints about 0056", () => {
    const about0056 = TEMPLATES.filter(
      (template) => template.text.includes("0056") && template.literal >= 12 && !/\.sql$/.test(template.text),
    );
    // 8 since #544: rehearse's stop verdict now names 0055–0060 rather than 0056.
    expect(about0056.length).toBeGreaterThan(7);
    expect(
      about0056
        .filter((template) => !RUNBOOK_SPANS.some((span) => template.pattern.test(span)))
        .map((template) => `${template.file}: ${template.text}`),
    ).toEqual([]);
  });

  it("quotes every subcommand's pass line and, where it can stop, its stop line", () => {
    const quoted = new Set(quotedKitLines().map((quote) => printedBy(quote)?.text));
    const verdicts = TEMPLATES.filter(
      (template) =>
        template.file.startsWith("commands") && /^[A-Z][a-z]+(?: [a-z]+)?: (ok|stop)\. /.test(template.text),
    );
    expect(verdicts.length).toBeGreaterThan(15);
    expect(
      verdicts.filter((template) => !quoted.has(template.text)).map((template) => `${template.file}: ${template.text}`),
    ).toEqual([]);
  });
});
