// Source guard for the writing screens, as ../shell/shell-guard.test.ts is for
// the shell: no words in the markup, no colour that is not a token of the new
// look, no small text, no control without a focus outline and nothing of the
// old look. Each check also runs on a bad sample, so it cannot pass by finding
// nothing.

import ts from "@typescript/typescript6";
import { describe, expect, it } from "vitest";

import { WAX_COLOURS } from "@/components/wax/params";

import { WRITE_SOURCES, filesIn, inSrc, parse, reachedFrom, read, visitAll } from "./source-files.test-data";

/** The only sheet that may hold the wax values, and the only file that may use it. */
const SWATCHES = "components/write/wax-swatches.module.css";
const SWATCHES_USER = "components/write/WaxPicker.tsx";
/** design.md "Tokens". */
const WAX_VALUES = {
  red: "#a3202c",
  blue: "#3f5a9c",
  green: "#3c7d62",
  ochre: "#bd872e",
  grey: "#7b8089",
  bone: "#cdc4b3",
};

const withoutComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const sheets = filesIn("components/write").filter((path) => path.endsWith(".css"));

const SPOKEN = new Set([
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "title",
  "alt",
  "placeholder",
  "label",
]);

/** The strings with a letter in them that `node` can evaluate to. */
function words(node: ts.Node | undefined): string[] {
  if (!node) return [];
  if (ts.isStringLiteralLike(node)) return /\p{L}/u.test(node.text) ? [node.text] : [];
  if (ts.isTemplateExpression(node)) {
    const parts = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)];
    return [...parts.filter((text) => /\p{L}/u.test(text)), ...node.templateSpans.flatMap((s) => words(s.expression))];
  }
  if (ts.isConditionalExpression(node)) return [...words(node.whenTrue), ...words(node.whenFalse)];
  if (ts.isBinaryExpression(node)) {
    const isAnd = node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken;
    return [...(isAnd ? [] : words(node.left)), ...words(node.right)];
  }
  if (
    ts.isJsxExpression(node) ||
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node)
  ) {
    return words(node.expression);
  }
  return [];
}

/** Every word written into the markup or a spoken attribute. */
function hardCoded(source: string): string[] {
  const found: string[] = [];
  visitAll(parse(source), (node) => {
    if (ts.isJsxText(node) && /\p{L}/u.test(node.text)) found.push(node.text.trim());
    if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) found.push(...words(node));
    if (ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) {
      const name = ts.isStringLiteral(node.name) ? node.name.text : node.name.getText();
      if (SPOKEN.has(name)) found.push(...words(node.initializer));
    }
  });
  return found;
}

const RAW_COLOUR = /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|hwb|lab|lch|oklab|oklch|color)a?\(|--wax[\w-]*/gi;

const newLook = /\n\[data-look="22"\] \{([^}]*)\}/.exec(read("app/globals.css"))?.[1] ?? "";
const TOKENS = [...newLook.matchAll(/(--[\w-]+):/g)].map((match) => match[1]);

/** How far a press has come, from 0 to 1. `usePressEnvelope` writes it. */
const PRESS_PROGRESS = "--press-progress";

const COLOUR_PROPERTY = /(?:^|-)(?:color|background|border|outline|fill|stroke|shadow)(?:$|-)/;
const COLOUR_FREE = /^(?:none|0|inherit|transparent|currentcolor|solid|auto|[\d.]+(?:px|rem|em|%))$/i;

/** Colours that are not a token of the new look, and tokens it does not have. */
function strangeColours(css: string): string[] {
  const clean = withoutComments(css);
  const found: string[] = clean.match(RAW_COLOUR) ?? [];
  for (const [, token = ""] of clean.matchAll(/var\(\s*(--[\w-]+)/g)) {
    if (token === PRESS_PROGRESS) continue;
    if (!TOKENS.includes(token) && !token.startsWith("--wax")) found.push(token);
  }
  // Named colours, such as `color: white`.
  for (const [, property = "", value = ""] of clean.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]/g)) {
    if (!COLOUR_PROPERTY.test(property) || /radius|offset|width|collapse|spacing/.test(property)) continue;
    const rest = value.replace(/var\([^)]*\)|\w+\([^)]*\)|#\w+/g, " ").split(/[\s,]+/);
    found.push(...rest.filter((word) => word && !COLOUR_FREE.test(word)));
  }
  return found;
}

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

const TAKES_OUTLINE_AWAY = /outline(?:-width|-style)?:\s*(?:none|0)/;

const CONTROLS = new Set(["a", "Link", "button", "input", "select", "textarea", "summary"]);

/** The controls whose class has no `:focus-visible` rule in its stylesheet. */
function withoutFocusRule(source: string, sheet: (specifier: string) => string): string[] {
  const file = parse(source);
  const imports = new Map<string, string>();
  const found: string[] = [];
  visitAll(file, (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const name = node.importClause?.name?.text;
      if (name && node.moduleSpecifier.text.endsWith(".css")) imports.set(name, node.moduleSpecifier.text);
    }
    if (!ts.isJsxOpeningLikeElement(node) || !CONTROLS.has(node.tagName.getText())) return;
    const className = node.attributes.properties.find(
      (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText() === "className",
    );
    const styled = [...(className?.getText() ?? "").matchAll(/\b(\w+)\.(\w+)\b/g)].some(([, object = "", name]) => {
      const specifier = imports.get(object);
      return specifier && new RegExp(`\\.${name}:focus-visible\\b`).test(withoutComments(sheet(specifier)));
    });
    if (!styled) found.push(node.tagName.getText());
  });
  return found;
}

/** Whether a file of `src/` holds a part of the old look. */
const isOldLook = (path: string) =>
  // Stylesheets and components come from the new look's folders only. The rules
  // and words in `live/` and `ui/` are plain modules.
  /\.(?:css|tsx)$/.test(path) && !/^components\/(?:write|shell|wax)\//.test(path);

/**
 * The two printed cards. They are already in the new look: white paper with a
 * sheet of its own (lib/cards), on any page. They still live in `live/`, so
 * Sealed, which opens them in place, may bring in these two and nothing else.
 */
const CARDS = ["components/live/BackupKeyCard.tsx", "components/live/LetterCard.tsx"];
const CARDS_USER = "components/write/SealedScreen.tsx";

/** The files of the old look that `path` brings in. */
function oldLookIn(path: string): string[] {
  const cards = path === CARDS_USER ? CARDS : [];
  // A file that is already seen is not looked into.
  return [...reachedFrom(path, new Set(cards))].filter((file) => isOldLook(file) && !cards.includes(file));
}

describe("the guard itself", () => {
  it("reads files", () => {
    expect(WRITE_SOURCES).toEqual(
      expect.arrayContaining([
        "components/write/ConfirmScreen.tsx",
        "components/write/LetterField.tsx",
        "components/write/LetterScreen.tsx",
        "components/write/NumberList.tsx",
        "components/write/NumbersScreen.tsx",
        "components/write/OfficialFigures.tsx",
        "components/write/OpeningPicker.tsx",
        "components/write/OwnNumber.tsx",
        "components/write/QuestionPanel.tsx",
        "components/write/QuestionsScreen.tsx",
        "components/write/SealScreen.tsx",
        "components/write/SealedScreen.tsx",
        "components/write/SourceDetails.tsx",
        "components/write/WaxPicker.tsx",
        "components/write/native-picker.ts",
        "components/write/numbers-rules.ts",
        "components/write/opening-steps.ts",
        "components/write/questions-rules.ts",
        "components/write/seal-rules.ts",
        "components/write/use-leaving.ts",
        "components/write/use-reduced-motion.ts",
      ]),
    );
    expect(sheets).toContain("components/write/ConfirmScreen.module.css");
    expect(sheets).toContain("components/write/LetterScreen.module.css");
    expect(sheets).toContain("components/write/NumbersScreen.module.css");
    expect(sheets).toContain("components/write/OpeningPicker.module.css");
    expect(sheets).toContain("components/write/QuestionsScreen.module.css");
    expect(sheets).toContain("components/write/SealScreen.module.css");
    expect(sheets).toContain("components/write/SealedScreen.module.css");
    expect(sheets).toContain("components/write/WaxPicker.module.css");
    expect(sheets).toContain(SWATCHES);
    expect(TOKENS).toHaveLength(9);
  });

  it.each([
    ["<p>Next</p>", "Next"],
    ['<p>{open ? "Next" : null}</p>', "Next"],
    ['<p>{open && "Next"}</p>', "Next"],
    ['<p>{label ?? "Next"}</p>', "Next"],
    ["<p>{`Next ${n}`}</p>", "Next "],
    ['<textarea aria-label="Letter" />', "Letter"],
    ['<input placeholder={"Name"} />', "Name"],
    ['const steps = [{ id: "seal", label: "Seal" }]', "Seal"],
  ])("finds the words in %s", (source, expected) => {
    expect(hardCoded(source)).toEqual([expected]);
  });

  it("allows words that come from copy.ts", () => {
    expect(hardCoded('<p id="x" className="y" aria-label={COPY.a}>{COPY.next} {count}</p>')).toEqual([]);
  });

  it.each([
    ["color: #fff", "#fff"],
    ["background: rgba(0, 0, 0, 0.5)", "rgba("],
    ["caret-color: var(--wax-red)", "--wax-red"],
    ["color: var(--paper)", "--paper"],
    ["color: white", "white"],
    ["border: 1px solid red", "red"],
  ])("finds the colour in %s", (line, expected) => {
    expect(strangeColours(`.a { ${line}; }`)).toEqual([expected]);
  });

  it("allows tokens", () => {
    expect(strangeColours(".a { color: var(--ink); outline: 2px solid var(--focus); border: 0; } /* #a3202c */")).toEqual([]);
  });

  it("finds small text and an outline taken away", () => {
    for (const size of ["15px", "0.9rem", "0.95em", "90%", "small", "clamp(14px, 2vw, 20px)", "2vw"]) {
      expect(smallSizes(`.a { font-size: ${size}; }`), size).toEqual([size]);
    }
    expect(smallSizes(".a { font: 400 12px/1 serif; }")).toHaveLength(1);
    expect(smallSizes(".a { font-size: 1rem; } .b { font-size: clamp(23px, 2.5vw, 31px); }")).toEqual([]);
    expect(".a:focus { outline: none; }").toMatch(TAKES_OUTLINE_AWAY);
    expect(".a { outline: 2px solid var(--focus); outline-offset: 3px; }").not.toMatch(TAKES_OUTLINE_AWAY);
  });

  it("finds a control with no focus rule", () => {
    const source = 'import s from "./A.css"; const A = () => <textarea className={s.a} />;';
    expect(withoutFocusRule(source, () => ".b:focus-visible { outline: 0; }")).toEqual(["textarea"]);
    expect(withoutFocusRule(source, () => ".a:focus-visible { outline: 2px solid; }")).toEqual([]);
    expect(withoutFocusRule("const A = () => <input />;", () => "")).toEqual(["input"]);
  });

  it("knows the old look", () => {
    for (const path of ["components/live/live.module.css", "components/ui/WaxSeal.tsx", "app/globals.css"]) {
      expect(isOldLook(path), path).toBe(true);
    }
    for (const path of ["components/live/write-draft.ts", "components/shell/Page.module.css"]) {
      expect(isOldLook(path), path).toBe(false);
    }
  });
});

describe.each(WRITE_SOURCES)("%s", (path) => {
  it("has no words in its markup and no colour of its own", () => {
    expect(hardCoded(read(path))).toEqual([]);
    expect(read(path).match(RAW_COLOUR)).toBeNull();
  });

  it("gives every control a :focus-visible rule", () => {
    expect(withoutFocusRule(read(path), (specifier) => read(inSrc(path, specifier) ?? specifier))).toEqual([]);
  });

  it("brings in nothing of the old look", () => {
    expect(oldLookIn(path)).toEqual([]);
  });
});

describe("the wax swatches", () => {
  it("are one background colour for each wax, and nothing else", () => {
    const rules = [...withoutComments(read(SWATCHES)).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(
      ([, selector = "", body = ""]) => [selector.trim(), body.trim()],
    );
    expect(rules).toEqual(
      Object.entries(WAX_VALUES).map(([wax, value]) => [`.${wax}`, `background-color: ${value};`]),
    );
    expect(Object.keys(WAX_VALUES)).toEqual([...WAX_COLOURS]);
  });

  it("are used by the wax picker only", () => {
    const users = filesIn("")
      .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
      .filter((path) => read(path).includes("wax-swatches"));
    expect(users).toEqual([SWATCHES_USER]);
  });
});

describe.each(sheets)("%s", (path) => {
  it.skipIf(path === SWATCHES)("takes every colour from the new look's tokens, and none from the wax", () => {
    expect(strangeColours(read(path))).toEqual([]);
  });

  it("has no text under 16 px and writes no words", () => {
    expect(smallSizes(read(path))).toEqual([]);
    expect(withoutComments(read(path))).not.toMatch(/content:[^;]*["'][^"';]*\p{L}/u);
  });

  it("never takes a focus outline away, and brings in no other sheet", () => {
    expect(withoutComments(read(path))).not.toMatch(TAKES_OUTLINE_AWAY);
    expect(withoutComments(read(path))).not.toMatch(/@import|composes:/);
  });
});
