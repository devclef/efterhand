// Source guard for the whole folder: the shell has no words, no addresses, no
// wax colours, no small text and no control without a focus outline.
//
// Words and addresses are found by parsing the source, as in
// ../no-jsx-text.test.ts. Each check also runs on a bad sample, so it cannot
// pass by finding nothing.

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const names = readdirSync(here, { recursive: true, encoding: "utf8" }).sort();
const read = (name: string) => readFileSync(join(here, name), "utf8");
const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const sources = names.filter((name) => /\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name));
const sheets = names.filter((name) => name.endsWith(".css"));

const SPOKEN = new Set([
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "title",
  "alt",
  "placeholder",
]);

const parse = (source: string) =>
  ts.createSourceFile("file.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

/** The literal strings `node` can evaluate to, or be built from. */
function literals(node: ts.Node | undefined): string[] {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return [node.text];
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.flatMap((s) => [...literals(s.expression), s.literal.text])];
  }
  if (ts.isConditionalExpression(node)) return [...literals(node.whenTrue), ...literals(node.whenFalse)];
  if (ts.isBinaryExpression(node)) {
    const kind = node.operatorToken.kind;
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return literals(node.right);
    const joins = [ts.SyntaxKind.PlusToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken];
    return joins.includes(kind) ? [...literals(node.left), ...literals(node.right)] : [];
  }
  if (
    ts.isJsxExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return literals(node.expression);
  }
  return [];
}

/** Every word and address written into the source, as "what: text". */
function hardCoded(source: string): string[] {
  const found: string[] = [];
  const report = (what: string, texts: string[], pattern: RegExp) => {
    for (const text of texts) if (pattern.test(text)) found.push(`${what}: ${text.trim()}`);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) report("text", [node.text], /\p{L}/u);
    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) report("text", literals(node), /\p{L}/u);
    // An attribute, a property of an object, or the default of a prop.
    if (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node) || ts.isBindingElement(node)) {
      const key = ts.isBindingElement(node) ? (node.propertyName ?? node.name) : node.name;
      const name = ts.isStringLiteral(key) ? key.text : key.getText();
      if (SPOKEN.has(name)) report(name, literals(node.initializer), /\p{L}/u);
      if (name === "href") report(name, literals(node.initializer), /\S/);
    }
    ts.forEachChild(node, visit);
  };
  visit(parse(source));
  return found;
}

/** Colours that do not come from a token. */
const rawColours = (css: string) =>
  withoutComments(css).match(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(|--wax[\w-]*/gi) ?? [];

/** Font sizes that are, or could become, smaller than 16 px. */
function smallSizes(css: string): string[] {
  return [...withoutComments(css).matchAll(/(?:^|[\s;{])font(-size)?:\s*([^;}]+)/g)]
    .filter(([, long, value = ""]) => {
      if (value.trim() === "inherit") return false;
      // The shorthand hides the size, so it is not allowed at all.
      if (!long) return true;
      const [, number, unit] = /^(?:clamp\(\s*)?([\d.]+)(px|rem)\s*(?:,|$)/.exec(value.trim()) ?? [];
      return !number || parseFloat(number) * (unit === "rem" ? 16 : 1) < 16;
    })
    .map(([, , value = ""]) => value.trim());
}

const CONTROLS = new Set(["a", "Link", "button", "input", "select", "textarea", "summary"]);

/**
 * The controls none of whose classes has a `:focus-visible` rule. A control may
 * take classes from two stylesheets (Field and TextArea share one with their
 * outline in it), so the rule has to be in one of them, not in both.
 */
function withoutFocusRule(source: string, sheet: (path: string) => string): string[] {
  const file = parse(source);
  const imports = new Map<string, string>();
  for (const node of file.statements) {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) continue;
    const name = node.importClause?.name?.text;
    if (name && node.moduleSpecifier.text.endsWith(".css")) imports.set(name, node.moduleSpecifier.text);
  }
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && CONTROLS.has(node.tagName.getText())) {
      const className = node.attributes.properties.find(
        (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === "className",
      );
      // Button builds its class outside the tag, so then the whole file counts.
      const text = (className ?? file).getText();
      const styled = [...text.matchAll(/\b(\w+)\.(\w+)\b/g)].some(([, object = "", name]) => {
        const path = imports.get(object);
        return path && new RegExp(`\\.${name}:focus-visible\\b`).test(withoutComments(sheet(path)));
      });
      if (!styled) found.push(node.tagName.getText());
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const WAXES = [
  ...readFileSync(join(process.cwd(), ".kiro/specs/22-one-of-a-kind/design.md"), "utf8").matchAll(
    /^\| (?:red|blue|green|ochre|grey|bone) \| `(#[0-9a-f]{6})` \|$/gm,
  ),
].map((match) => match[1] ?? "");

describe("the guard itself", () => {
  it("reads every component and stylesheet of the shell", () => {
    expect(sources).toEqual(
      expect.arrayContaining([
        "BottomBar.tsx",
        "Button.tsx",
        "Field.tsx",
        "Footer.tsx",
        "Header.tsx",
        "LeaveDialog.tsx",
        "Page.tsx",
        "TextArea.tsx",
        "TextButton.tsx",
        "Tick.tsx",
        "leave-dialog-control.ts",
      ]),
    );
    expect(sheets.length).toBeGreaterThanOrEqual(11);
    expect(WAXES).toHaveLength(6);
  });

  it.each([
    ["<p>Leave</p>", "text: Leave"],
    ['<p>{open ? "Leave" : null}</p>', "text: Leave"],
    ['<p>{label ?? "Leave"}</p>', "text: Leave"],
    ['<nav aria-label="Pages" />', "aria-label: Pages"],
    ["<nav aria-label={`Step ${n}`} />", "aria-label: Step"],
    ['<img alt={"A seal"} />', "alt: A seal"],
    ['<input placeholder="Name" />', "placeholder: Name"],
    ['const F = ({ title = "Leave" }) => <h2>{title}</h2>', "title: Leave"],
    ['<a href="/" />', "href: /"],
    ["<a href={`/l/${id}`} />", "href: /l/"],
    ['const links = [{ href: "/seal" }]', "href: /seal"],
  ])("finds the literal in %s", (source, expected) => {
    expect(hardCoded(source)).toEqual([expected]);
  });

  it("allows words and addresses that come in as props", () => {
    expect(
      hardCoded('<a href={link.href} aria-label={label} title={title} className="x">{label}<img alt="" /></a>'),
    ).toEqual([]);
  });

  it("finds raw colours and small text", () => {
    expect(rawColours(".a { color: #fff; background: rgba(0, 0, 0, 0.5); border-color: var(--wax-red); }")).toHaveLength(3);
    expect(rawColours(".a { color: var(--ink); background: none; } /* #a3202c */")).toEqual([]);
    for (const size of ["15px", "0.9rem", "0.95em", "90%", "small", "clamp(14px, 2vw, 20px)", "2vw"]) {
      expect(smallSizes(`.a { font-size: ${size}; }`), size).toEqual([size]);
    }
    expect(smallSizes(".a { font: 400 12px/1 serif; }")).toHaveLength(1);
    expect(smallSizes(".a { font-size: 1rem; } .b { font-size: clamp(23px, 2.5vw, 31px); }")).toEqual([]);
  });

  it("finds a control with no focus rule", () => {
    const source = 'import s from "./A.css"; const A = () => <button className={s.a} />;';
    expect(withoutFocusRule(source, () => ".a { color: red; } .b:focus-visible { outline: 0; }")).toEqual(["button"]);
    expect(withoutFocusRule(source, () => ".a:focus-visible { outline: 2px solid; }")).toEqual([]);
    expect(withoutFocusRule("const A = () => <input />;", () => "")).toEqual(["input"]);
  });
});

describe.each(sources)("%s", (name) => {
  it("has no words, no address and no wax colour of its own", () => {
    expect(hardCoded(read(name))).toEqual([]);
    expect(WAXES.filter((wax) => read(name).toLowerCase().includes(wax))).toEqual([]);
  });

  it("gives every control a :focus-visible rule", () => {
    expect(withoutFocusRule(read(name), (path) => read(path))).toEqual([]);
  });
});

describe.each(sheets)("%s", (name) => {
  it("takes every colour from a token, and none from the wax", () => {
    expect(rawColours(read(name))).toEqual([]);
  });

  it("has no text under 16 px and writes no words", () => {
    expect(smallSizes(read(name))).toEqual([]);
    expect(withoutComments(read(name))).not.toMatch(/content:[^;]*["'][^"';]*\p{L}/u);
  });

  it("never takes a focus outline away", () => {
    expect(withoutComments(read(name))).not.toMatch(/outline(?:-width|-style)?:\s*(?:none|0)/);
  });
});
