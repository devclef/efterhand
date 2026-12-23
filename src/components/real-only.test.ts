// Every letter is a real letter. The 30-second rehearsal, its simulated passkey
// and the REAL_SEALING switch are gone from the pages (issue 25), and this scan
// keeps them out.
//
// It parses each non-test source with the TypeScript parser, so a word in a
// comment never counts. Every rule runs on samples it must catch and samples it
// must allow, so the scan cannot pass by finding nothing.
//
// Allowed on purpose: `variant` on SceneShell and EnvelopeView, the press
// control's PressMode and the motion setting's MotionMode.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const SCANNED = ["app", "components", "lib/cards", "lib/ics"];
const API = "app/api/";

/** Where a `mode` or `real` prop would bring back a second kind of letter. */
const FLOW = /^(?:app\/(?:seal|l)|components\/(?:live|reveal|ceremony))\//;

interface Scanned {
  /** Path under src/, with forward slashes. */
  name: string;
  file: ts.SourceFile;
}

type Rule = (node: ts.Node, source: Scanned) => boolean;

/** The module a static import, re-export, `import()` or type import names. */
function moduleOf(node: ts.Node): string | null {
  const at =
    ts.isImportDeclaration(node) || ts.isExportDeclaration(node)
      ? node.moduleSpecifier
      : ts.isCallExpression(node) &&
          node.expression.kind === ts.SyntaxKind.ImportKeyword
        ? node.arguments[0]
        : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)
          ? node.argument.literal
          : undefined;
  return at !== undefined && ts.isStringLiteralLike(at) ? at.text : null;
}

/** The text of a string, a template part or JSX text. Null for any other node. */
function textOf(node: ts.Node): string | null {
  return ts.isStringLiteralLike(node) ||
    ts.isTemplateHead(node) ||
    ts.isTemplateMiddleOrTemplateTail(node) ||
    ts.isJsxText(node)
    ? node.text
    : null;
}

/** The name of a type member, a class or object property, a JSX prop or a destructured prop. */
function memberOf(node: ts.Node): string | null {
  if (ts.isBindingElement(node)) {
    return (node.propertyName ?? node.name).getText();
  }
  if (
    ts.isPropertySignature(node) ||
    ts.isMethodSignature(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertyAssignment(node) ||
    ts.isShorthandPropertyAssignment(node) ||
    ts.isJsxAttribute(node)
  ) {
    return ts.isStringLiteralLike(node.name)
      ? node.name.text
      : node.name.getText();
  }
  return null;
}

const PRESS_MODES = new Set(["write", "setting", "inert"]);

/** PressMode, or its values written out, and MotionMode. Neither is a letter kind. */
function isPressOrMotionMode(type: ts.TypeNode | undefined): boolean {
  if (type === undefined) return false;
  if (ts.isTypeReferenceNode(type)) {
    return ["PressMode", "MotionMode"].includes(type.typeName.getText());
  }
  return (
    ts.isUnionTypeNode(type) &&
    type.types.every(
      (part) =>
        ts.isLiteralTypeNode(part) &&
        ts.isStringLiteral(part.literal) &&
        PRESS_MODES.has(part.literal.text),
    )
  );
}

const RETIRED_MODULE = /(?:^|\/)(?:simulated-port|demo-key|feature-flags)(?:\.[jt]s)?$/;
const RETIRED_NAMES = new Set(["createSimulatedPort", "realSealingOn"]);
/** `/demo` and anything under it, or the demo API. Not `lib/figures/demo`. */
const RETIRED_PATH = /(?:^|[^\w/])\/demo(?=$|[^\w-])|\/api\/letters\/demo\b/;
const RETIRED_MEMBERS = new Set([
  "letterKind",
  "rehearsal",
  "simulated",
  "showDemoLabel",
  "demo2On",
]);
const RETIRED_COPY =
  /\b(?:30|thirty)[\s-]seconds?\b|\brehears|\bsimulat|\bsoftware passkey\b|\blive demo\b/i;

const RULES = {
  "retired import": (node) => RETIRED_MODULE.test(moduleOf(node) ?? ""),
  "retired function": (node) =>
    ts.isIdentifier(node) && RETIRED_NAMES.has(node.text),
  "retired path": (node) => RETIRED_PATH.test(textOf(node) ?? ""),
  "retired prop or member": (node) =>
    RETIRED_MEMBERS.has(memberOf(node) ?? ""),
  "mode or real prop": (node, { name }) =>
    FLOW.test(name) &&
    ts.isPropertySignature(node) &&
    ["mode", "real"].includes(node.name.getText()) &&
    !isPressOrMotionMode(node.type),
  "rehearsal wording": (node) => RETIRED_COPY.test(textOf(node) ?? ""),
} satisfies Record<string, Rule>;

type RuleName = keyof typeof RULES;

/** Every break of the given rules in one source, as "path:line: rule: text". */
function findings(name: string, source: string, rules: RuleName[]): string[] {
  const file = ts.createSourceFile(
    name,
    source,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    for (const rule of rules) {
      if (RULES[rule](node, { name, file })) {
        const { line } = file.getLineAndCharacterOfPosition(node.getStart(file));
        found.push(`${name}:${line + 1}: ${rule}: ${node.getText(file).trim()}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Kept out of literal import text, so reveal/import-boundary.test.ts skips the samples. */
const CRYPTO = "@/lib/crypto";

const PROP_FILE = "components/live/Sample.tsx";

/** For each rule, sources it must report and sources it must leave alone. */
const SAMPLES: Record<RuleName, { caught: string[]; allowed: string[] }> = {
  "retired import": {
    caught: [
      `import { a } from "${CRYPTO}/simulated-port";`,
      'import type { A } from "../../lib/letter-store/demo-key";',
      'import { flag } from "@/lib/feature-flags";',
      'export * from "@/lib/feature-flags";',
      `const a = await import("${CRYPTO}/simulated-port");`,
      'type A = import("@/lib/feature-flags").Flag;',
    ],
    allowed: [
      'import { a } from "@/lib/figures/demo";',
      '// import { flag } from "@/lib/feature-flags";',
    ],
  },
  "retired function": {
    caught: ["const port = createSimulatedPort();", "if (realSealingOn()) go();"],
    allowed: ["// realSealingOn() is gone", "const port = createPort();"],
  },
  "retired path": {
    caught: [
      'fetch("/api/letters/demo/seal");',
      "fetch(`/api/letters/demo/${id}`);",
      'const a = <a href="/demo">x</a>;',
      'const a = "/demo/live";',
      "const a = `${origin}/demo/live?x=1`;",
    ],
    allowed: [
      'fetch("/api/letters/seal");',
      'const a = "/demography";',
      'import { a } from "@/lib/figures/demo";',
      "// the old /demo/live page",
    ],
  },
  "retired prop or member": {
    caught: [
      "interface P { letterKind: string }",
      "type P = { rehearsal?: boolean };",
      "const a = <Seal simulated />;",
      "function A({ showDemoLabel }: P) {}",
      "const a = { demo2On: true };",
    ],
    allowed: [
      "interface P { letter: string }",
      'const a = <SceneShell variant="plain" demo={false} />;',
    ],
  },
  "mode or real prop": {
    caught: [
      'interface P { mode: "demo" | "real" }',
      "type P = { real?: boolean };",
      "function A({ mode }: { mode: SealPageMode }) {}",
      "interface P { mode: string }",
    ],
    allowed: [
      "interface P { mode: PressMode }",
      'interface P { mode?: "write" | "setting" }',
      "interface P { mode: MotionMode }",
      "interface P { variant: EnvelopeViewVariant }",
    ],
  },
  "rehearsal wording": {
    caught: [
      'const a = "The live demo locks it for a while.";',
      'const a = "It opens 30 seconds after you seal it.";',
      "const a = <p>A 30-second lock</p>;",
      "const a = `Wait thirty seconds, ${name}`;",
      'const a = "This is a rehearsal.";',
      'const a = "Use a simulated passkey";',
    ],
    allowed: [
      'const a = "Time remaining: 130 seconds.";',
      "// aborts after 30 seconds",
      'const a = "Lock the letter with your passkey.";',
    ],
  },
};

const RULE_NAMES = Object.keys(RULES) as RuleName[];

const sources = SCANNED.flatMap((dir) =>
  readdirSync(join(SRC, dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name)),
)
  .map((path) => relative(SRC, path).split(sep).join("/"))
  .filter((name) => /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name))
  .filter((name) => !name.startsWith(API));

describe("the scan can find each leftover", () => {
  for (const rule of RULE_NAMES) {
    it.each(SAMPLES[rule].caught)(`${rule} catches %s`, (sample) => {
      expect(findings(PROP_FILE, sample, [rule])).not.toEqual([]);
    });

    it.each(SAMPLES[rule].allowed)(`${rule} allows %s`, (sample) => {
      expect(findings(PROP_FILE, sample, [rule])).toEqual([]);
    });
  }

  it("asks about mode and real only on the sealing and opening components", () => {
    const sample = "interface P { mode: string }";
    const rule: RuleName[] = ["mode or real prop"];
    expect(findings("components/reveal/A.tsx", sample, rule)).toHaveLength(1);
    expect(findings("app/l/[id]/page.tsx", sample, rule)).toHaveLength(1);
    expect(findings("components/landing/A.tsx", sample, rule)).toEqual([]);
  });
});

describe("the sealing and opening pages are real-only", () => {
  it("scans the pages, the components, the cards and the calendar file", () => {
    expect(sources).toEqual(
      expect.arrayContaining([
        "app/seal/page.tsx",
        "app/l/[id]/page.tsx",
        "components/live/SealPage.tsx",
        "components/reveal/OpeningFlow.tsx",
        "lib/cards/index.ts",
        "lib/ics/build-ics.ts",
      ]),
    );
    expect(sources.filter((name) => name.startsWith(API))).toEqual([]);
  });

  // One test per file, so a slow machine never meets the default timeout.
  it.each(sources)("%s holds no leftover", (name) => {
    const source = readFileSync(join(SRC, name), "utf8");
    expect(findings(name, source, RULE_NAMES)).toEqual([]);
  });
});
