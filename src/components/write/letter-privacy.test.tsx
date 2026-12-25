// Nothing typed on the Letter, Questions and Numbers screens is stored or sent (spec 22,
// Requirements 4.6 and 12.4). First the screens' own handlers run, without a
// DOM (`fake-hooks.test-data.ts`), with recorders in place of everything that
// could store or send. Then their source is searched for them.

import ts from "@typescript/typescript6";
import type * as ReactModule from "react";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("react-dom", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("./fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);

import { OCCASIONS } from "@/components/live/occasions";
import { listPickableSeries } from "@/components/live/catalogue-list";
import { catalogueMetric, makeFigures } from "@/components/live/test-figures.test-data";
import { INITIAL_WRITE_DRAFT, reduceWriteDraft } from "@/components/live/write-draft";
import { LeaveDialog, type LeaveDialogProps } from "@/components/shell/LeaveDialog";

import { WRITE_COPY } from "./copy";
import { runScreen } from "./fake-hooks.test-data";
import { fakePage, type FakePage } from "./fake-page";
import { LetterField } from "./LetterField";
import { INITIAL_PROMPT_MEMORY, hasAnythingTyped } from "./letter-rules";
import { LetterScreen } from "./LetterScreen";
import { NumberList } from "./NumberList";
import { NumbersScreen } from "./NumbersScreen";
import { OfficialFigures } from "./OfficialFigures";
import { OwnNumber } from "./OwnNumber";
import { QuestionPanel } from "./QuestionPanel";
import { QuestionsScreen } from "./QuestionsScreen";
import { WRITE_SOURCES, parse, reachedFrom, read, visitAll } from "./source-files.test-data";
import { useLeaving } from "./use-leaving";

const NAME = "Zanzibar";
const LETTER = "Quokkas and marzipan";
const QUESTION = "Which otter juggles?";
const ANSWER = "Bartholomew probably";
const OWN = { name: "Umbrellas", value: "7654321", unit: "handfuls", region: "Trondheim", period: "2026-11" };
const loaded = makeFigures([
  { metric: catalogueMetric("us-diesel"), figures: [{ period: "2026-12-21", value: "2.222" }] },
]);

/** Every use of something that stores or sends. */
let used: string[];
/** Everything written to the console. */
let logged: unknown[];
let page: FakePage;
let documentLike: EventTarget;

/** Stands for a global. Any use at all is recorded: read, write, call or new. */
function recorder(name: string): unknown {
  const record = <T,>(result: T) => (): T => {
    used.push(name);
    return result;
  };
  return new Proxy(function () {}, {
    get: record(() => {}),
    set: record(true),
    has: record(true),
    deleteProperty: record(true),
    apply: record(undefined),
    construct: record({}),
  });
}

const GLOBALS = [
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
  "cookieStore",
  "fetch",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
] as const;

const CONSOLE = ["log", "info", "warn", "error", "debug", "trace", "dir", "table"] as const;

beforeEach(() => {
  used = [];
  logged = [];
  page = fakePage();
  documentLike = Object.defineProperty(
    Object.assign(new EventTarget(), { fonts: new EventTarget(), activeElement: null }),
    "cookie",
    { get: () => void used.push("cookie"), set: () => void used.push("cookie") },
  );
  const navigatorLike = { sendBeacon: recorder("sendBeacon"), serviceWorker: recorder("serviceWorker") };
  for (const name of GLOBALS) {
    const stub = recorder(name);
    vi.stubGlobal(name, stub);
    Object.assign(page, { [name]: stub });
  }
  Object.assign(page, { scrollBy() {}, document: documentLike, navigator: navigatorLike });
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", documentLike);
  vi.stubGlobal("navigator", navigatorLike);
  vi.stubGlobal("location", page.location);
  vi.stubGlobal("history", page.history);
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    disconnect() {}
  });
  for (const method of CONSOLE) {
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => void logged.push(...args));
  }
  router.push.mockReset();
  router.replace.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type ScreenName = "letter" | "questions" | "numbers";

function mount() {
  const onNext = vi.fn();
  let shown: ScreenName = "letter";
  let draft = INITIAL_WRITE_DRAFT;
  let promptMemory = INITIAL_PROMPT_MEMORY;

  // A parent as `useLeaving` wants it: it stays while the screens change.
  // Under it, the screens run as plain functions, so each has its own hooks.
  function Parent(call: boolean): ReactNode {
    const leaving = useLeaving(hasAnythingTyped(draft));
    const shared = {
      draft,
      leaving,
      onNext,
      onDraftChange(event: Parameters<typeof reduceWriteDraft>[1]) {
        draft = reduceWriteDraft(draft, event);
        running?.render();
      },
    };
    const letter = {
      ...shared,
      promptMemory,
      onPromptMemoryChange(memory: typeof promptMemory) {
        promptMemory = memory;
        running?.render();
      },
    };
    const questions = {
      ...shared,
      occasion: promptMemory.occasion,
      figures: null,
      sealingDay: "2026-12-24",
      onOpenNumbers() {},
      onBack() {},
    };
    const numbers = {
      ...shared,
      figures: { status: "ready" as const, pickable: listPickableSeries(loaded), figures: loaded },
      sealingDay: "2026-12-24",
      onDone: onNext,
    };
    if (shown === "letter") return call ? LetterScreen(letter) : <LetterScreen {...letter} />;
    if (shown === "numbers") return call ? NumbersScreen(numbers) : <NumbersScreen {...numbers} />;
    return call ? QuestionsScreen(questions) : <QuestionsScreen {...questions} />;
  }

  let running: ReturnType<typeof runScreen> | undefined;
  const run = () => runScreen(() => Parent(true), [
    LetterField,
    QuestionPanel,
    NumberList,
    OfficialFigures,
    OwnNumber,
  ]);
  running = run();
  const screen = () => running as ReturnType<typeof runScreen>;

  const header = () => screen().find("header", ({ props: its }) => "wordmark" in its) as never as {
    wordmark: { onClick(event: object): void };
    action: { onClick(): void };
  };
  const unmount = () => screen().unmount();

  return {
    onNext,
    draft: () => draft,
    press: (label: string) => screen().press(label),
    fill: (field: string, value: string) => screen().fill(field, value),
    /** One character at a time, as a keyboard does. */
    type(field: string, text: string) {
      for (let end = 1; end <= text.length; end++) screen().fill(field, text.slice(0, end));
    },
    /** The other screen, with the same draft. */
    goTo(next: ScreenName) {
      unmount();
      shown = next;
      running = undefined;
      running = run();
    },
    pressLeave: () => header().action.onClick(),
    pressWordmark: () => header().wordmark.onClick({ button: 0, preventDefault() {} }),
    dialog: () =>
      screen().find("dialog", ({ type }) => type === LeaveDialog) as never as LeaveDialogProps,
    /** What the writer sees now, by React's own renderer. */
    html: () => {
      const Shown = () => Parent(false);
      return renderToStaticMarkup(<Shown />);
    },
    showsProblem: () =>
      screen().has(({ props: its }) => its["aria-invalid"] === true || !!its.error),
    unmount,
  };
}

/** Each way out asks, and the writer stays. */
function askedAtEveryExit(screen: ReturnType<typeof mount>) {
  for (const exit of [screen.pressLeave, screen.pressWordmark, page.pressBack]) {
    exit();
    expect(screen.dialog().open).toBe(true);
    screen.dialog().onKeep();
    expect(screen.dialog().open).toBe(false);
  }
  page.fire(new Event("beforeunload", { cancelable: true }));
}

/** What a writer may do, and leave in the end. */
function writeAndLeave() {
  const screen = mount();

  screen.press(WRITE_COPY.next);
  expect(screen.showsProblem()).toBe(true);
  screen.type("letter-name", NAME);
  screen.type("letter", LETTER);
  expect(screen.showsProblem()).toBe(false);

  screen.fill("letter", LETTER.repeat(300));
  screen.press(WRITE_COPY.next);
  expect(screen.showsProblem()).toBe(true);
  expect(screen.onNext).not.toHaveBeenCalled();
  screen.html();
  screen.fill("letter", LETTER);

  for (const { label } of OCCASIONS) {
    screen.press(WRITE_COPY.prompt);
    screen.press(label);
  }
  screen.press(WRITE_COPY.prompt);
  documentLike.dispatchEvent(Object.assign(new Event("keydown"), { key: "Escape" }));

  screen.press(WRITE_COPY.next);
  expect(screen.onNext.mock.calls).toEqual([[]]);

  askedAtEveryExit(screen);
  expect(screen.draft()).toMatchObject({ name: NAME, text: LETTER });
  expect(screen.html()).toContain(LETTER);

  screen.goTo("questions");
  screen.press(WRITE_COPY.next);
  expect(screen.showsProblem()).toBe(true);
  screen.type("question-1", QUESTION);
  screen.type("answer-1", ANSWER);
  expect(screen.showsProblem()).toBe(false);
  screen.press(WRITE_COPY.addQuestion);
  screen.fill("question-2", QUESTION.repeat(20));
  screen.press(WRITE_COPY.next);
  expect(screen.showsProblem()).toBe(true);
  expect(screen.onNext).toHaveBeenCalledTimes(1);
  screen.press("Remove question 2");
  screen.press(WRITE_COPY.next);
  expect(screen.onNext.mock.calls).toEqual([[], []]);
  askedAtEveryExit(screen);
  expect(screen.draft()).toMatchObject({ questions: [QUESTION], answers: [ANSWER] });
  expect(screen.html()).toContain(ANSWER);

  screen.goTo("numbers");
  screen.fill("figure-us-diesel", "on");
  screen.type("own-name", OWN.name);
  screen.press(WRITE_COPY.done);
  expect(screen.showsProblem()).toBe(true);
  expect(screen.onNext).toHaveBeenCalledTimes(2);
  screen.type("own-value", OWN.value);
  screen.type("own-unit", OWN.unit);
  screen.type("own-region", OWN.region);
  screen.type("own-period", OWN.period);
  expect(screen.showsProblem()).toBe(false);
  screen.press(WRITE_COPY.done);
  expect(screen.onNext).toHaveBeenCalledTimes(3);
  askedAtEveryExit(screen);
  expect(screen.draft()).toMatchObject({ metricIds: ["us-diesel"], selfReported: [OWN] });
  expect(screen.html()).toContain(OWN.name);
  return screen;
}

describe("while a letter is written", () => {
  it.each(["home", "back"] as const)("stores nothing and sends nothing, then leaves (%s)", (way) => {
    const screen = writeAndLeave();
    if (way === "home") screen.pressLeave();
    else page.pressBack();
    screen.dialog().onLeave();
    page.settle();
    screen.unmount();

    // It did leave.
    if (way === "home") expect(router.replace.mock.calls).toEqual([["/"]]);
    else expect(page.index()).toBe(0);
    expect(used).toEqual([]);
    expect(logged).toEqual([]);
    // Every address and history entry, and every address given to the router.
    expect(page.pushes).toHaveLength(1);
    const traces = JSON.stringify([
      page.entries,
      page.pushes,
      router.push.mock.calls,
      router.replace.mock.calls,
    ]);
    const typed = [NAME, LETTER, QUESTION, ANSWER, ...Object.values(OWN)].join(" ").split(/\W+/);
    for (const word of typed.filter((part) => part.length > 5)) {
      expect(decodeURIComponent(traces)).not.toContain(word);
    }
  });

  it("has no form around the fields, and no button that submits", () => {
    const screen = mount();
    const letter = screen.html();
    expect(letter).toContain('name="letter-name"');
    expect(letter).toContain('name="letter"');
    screen.goTo("questions");
    const questions = screen.html();
    screen.goTo("numbers");
    const html = letter + questions + screen.html();
    expect(html).toContain('name="own-name"');
    expect(html).toContain('name="question-1"');
    expect(html).toContain('name="answer-1"');
    expect(html).not.toMatch(/<form|\sform(?:action)?=/i);
    const buttons = html.match(/<button[^>]*>/g) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) expect(button).toContain('type="button"');
  });

  it("would notice each way to store or send", () => {
    localStorage.setItem("a", NAME);
    window.sessionStorage.a = NAME;
    indexedDB.open("a");
    void caches.open("a");
    void cookieStore.set("a", NAME);
    document.cookie = NAME;
    void fetch("/", { method: "POST", body: NAME });
    new XMLHttpRequest();
    new WebSocket("wss://letters.test");
    new EventSource("/");
    navigator.sendBeacon("/", NAME);
    void navigator.serviceWorker.register("/");
    expect(new Set(used)).toEqual(new Set([...GLOBALS, "cookie", "sendBeacon", "serviceWorker"]));
    console.log(NAME);
    expect(logged).toEqual([NAME]);
  });
});

const FORBIDDEN = new Set([
  ...GLOBALS,
  "cookie",
  "sendBeacon",
  "serviceWorker",
  "console",
  "formAction",
  "useActionState",
  "useFormState",
  "requestSubmit",
]);

/** Every way to store, send or log that the source names, once each. */
function waysOut(source: string): string[] {
  const found = new Set<string>();
  visitAll(parse(source), (node) => {
    // Names, and `window["localStorage"]`. Comments and copy are neither.
    if (ts.isIdentifier(node) && FORBIDDEN.has(node.text)) found.add(node.text);
    if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) {
      if (FORBIDDEN.has(node.argumentExpression.text)) found.add(node.argumentExpression.text);
    }
    if (ts.isExpressionStatement(node) && ts.isStringLiteral(node.expression)) {
      if (node.expression.text === "use server") found.add("use server");
    }
    // `Form` is next/form.
    if (ts.isJsxOpeningLikeElement(node) && /^form$/i.test(node.tagName.getText())) found.add("form");
  });
  return [...found];
}

describe("the source", () => {
  /** This folder, and what the screens bring in from others. */
  const screens = ["LetterScreen", "QuestionsScreen", "NumbersScreen"].map((name) => `components/write/${name}.tsx`);
  const files = [...new Set([...WRITE_SOURCES, ...screens.flatMap((path) => [...reachedFrom(path)])])]
    .filter((path) => !path.endsWith(".css"));

  it("is read from this folder and the ones it uses", () => {
    expect(files).toEqual(
      expect.arrayContaining([
        "components/write/LetterField.tsx",
        "components/write/LetterScreen.tsx",
        "components/write/NumberList.tsx",
        "components/write/NumbersScreen.tsx",
        "components/write/OfficialFigures.tsx",
        "components/write/OwnNumber.tsx",
        "components/write/QuestionPanel.tsx",
        "components/write/QuestionsScreen.tsx",
        "components/write/questions-rules.ts",
        "components/write/growing-field.ts",
        "components/write/leaving.ts",
        "components/write/use-leaving.ts",
        "components/live/write-draft.ts",
        "components/shell/LeaveDialog.tsx",
      ]),
    );
  });

  it.each(files)("%s names no way to store, send or log", (path) => {
    expect(waysOut(read(path))).toEqual([]);
  });

  it.each([
    ["localStorage.setItem('k', text)", "localStorage"],
    ["window.sessionStorage.k = text", "sessionStorage"],
    ['window["localStorage"].k = text', "localStorage"],
    ["const { localStorage: store } = window", "localStorage"],
    ["indexedDB.open('k')", "indexedDB"],
    ["document.cookie = text", "cookie"],
    ["cookieStore.set('k', text)", "cookieStore"],
    ["caches.open('k')", "caches"],
    ["fetch('/api', { body: text })", "fetch"],
    ["const send = globalThis.fetch", "fetch"],
    ["new XMLHttpRequest()", "XMLHttpRequest"],
    ["navigator.sendBeacon('/api', text)", "sendBeacon"],
    ["new WebSocket(url)", "WebSocket"],
    ["new EventSource(url)", "EventSource"],
    ["navigator.serviceWorker.register('/sw.js')", "serviceWorker"],
    ["console.log(text)", "console"],
    ['"use server"; export async function save() {}', "use server"],
    ['async function save() { "use server"; }', "use server"],
    ["const a = <form action={save}><textarea /></form>", "form"],
    ["const a = <Form action='/seal'><textarea /></Form>", "form"],
    ["const a = <button formAction={save} />", "formAction"],
  ])("would find %s", (sample, expected) => {
    expect(waysOut(sample)).toEqual([expected]);
  });

  it("allows the words in comments and copy", () => {
    expect(waysOut('// no localStorage\nconst note = "We never fetch or console you.";')).toEqual([]);
  });
});
