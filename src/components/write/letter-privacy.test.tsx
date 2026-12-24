// Nothing typed on the Letter screen is stored or sent (spec 22, Requirements
// 4.6 and 12.4). First the screen's own handlers run with recorders in place of
// everything that could store or send. Then its source is searched for them.
//
// The repo has no DOM test environment, so React's hooks are small stand-ins
// while the screen runs, and the handlers are read from the elements it returns.

import ts from "@typescript/typescript6";
import type * as ReactModule from "react";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface Slot {
  value?: unknown;
  deps?: readonly unknown[];
  effect?: () => void | (() => void);
  cleanup?: void | (() => void);
  due?: boolean;
}

const fake = vi.hoisted(() => ({
  slots: null as Slot[] | null,
  at: 0,
  render: () => {},
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("next/navigation", () => ({ useRouter: () => fake.router }));
vi.mock("react-dom", async (original) => ({
  ...(await original<object>()),
  flushSync: (change: () => void) => change(),
}));
vi.mock("react", async (original) => {
  const actual = await original<typeof ReactModule>();
  const next = (slots: Slot[], first: () => unknown) => (slots[fake.at++] ??= { value: first() });
  const effectLike = (real: typeof actual.useEffect): typeof actual.useEffect => (effect, deps) => {
    if (!fake.slots) return real(effect, deps);
    const slot = next(fake.slots, () => undefined);
    slot.due = !deps || !slot.deps?.every((dep, i) => Object.is(dep, deps[i]));
    if (slot.due) Object.assign(slot, { effect, deps });
  };
  return {
    ...actual,
    useId: () => (fake.slots ? "id" : actual.useId()),
    useRef: (first: unknown) =>
      fake.slots ? next(fake.slots, () => ({ current: first })).value : actual.useRef(first),
    useState: (first: unknown) => {
      if (!fake.slots) return actual.useState(first);
      const slot = next(fake.slots, () => first);
      const set = (value: unknown) => {
        if (Object.is(slot.value, value)) return;
        slot.value = value;
        fake.render();
      };
      return [slot.value, set];
    },
    useEffect: effectLike(actual.useEffect),
    useLayoutEffect: effectLike(actual.useLayoutEffect),
  };
});

import { OCCASIONS } from "@/components/live/occasions";
import { INITIAL_WRITE_DRAFT, reduceWriteDraft } from "@/components/live/write-draft";
import { LeaveDialog, type LeaveDialogProps } from "@/components/shell/LeaveDialog";

import { WRITE_COPY } from "./copy";
import { fakePage, type FakePage } from "./fake-page";
import { LetterField } from "./LetterField";
import { INITIAL_PROMPT_MEMORY } from "./letter-rules";
import { LetterScreen, type LetterScreenProps } from "./LetterScreen";
import { WRITE_SOURCES, parse, reachedFrom, read, visitAll } from "./source-files.test-data";

const NAME = "Zanzibar";
const LETTER = "Quokkas and marzipan";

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
  fake.router.push.mockReset();
  fake.router.replace.mockReset();
});

afterEach(() => {
  fake.slots = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = Record<string, unknown>;

/** Every element in `value`: in children, and in props such as `bottomBar`. */
function elementsIn(value: unknown): ReactElement<Props>[] {
  if (Array.isArray(value)) return value.flatMap(elementsIn);
  if (!isValidElement<Props>(value)) return [];
  if (value.type === LetterField) return elementsIn(LetterField(value.props as never));
  return [value, ...Object.values(value.props).flatMap(elementsIn)];
}

function mount() {
  const slots: Slot[] = [];
  const onNext = vi.fn();
  let draft = INITIAL_WRITE_DRAFT;
  let promptMemory = INITIAL_PROMPT_MEMORY;
  let elements: ReactElement<Props>[] = [];
  let rendering = false;
  let again = false;

  const props = (): LetterScreenProps => ({
    draft,
    promptMemory,
    onNext,
    onDraftChange(event) {
      draft = reduceWriteDraft(draft, event);
      render();
    },
    onPromptMemoryChange(memory) {
      promptMemory = memory;
      render();
    },
  });

  /** A component that only runs the screen's hooks. */
  const Screen = LetterScreen as (props: LetterScreenProps) => ReactNode;

  function render() {
    // The screen sets state while it renders: then it renders once more.
    again = true;
    if (rendering) return;
    while (again) {
      again = false;
      rendering = true;
      fake.slots = slots;
      fake.at = 0;
      elements = elementsIn(Screen(props()));
      fake.slots = null;
      rendering = false;
    }
    for (const { type, props: its } of elements) {
      if (typeof type !== "string" || !its.ref) continue;
      (its.ref as { current: unknown }).current ??= {
        style: {},
        scrollHeight: 40,
        clientWidth: 300,
        focus() {},
        getBoundingClientRect: () => ({ top: 0, bottom: 40, height: 40 }),
      };
    }
    const due = slots.filter((slot) => slot.due);
    for (const slot of due) slot.cleanup?.();
    for (const slot of due) {
      slot.due = false;
      slot.cleanup = slot.effect?.();
    }
  }
  fake.render = render;
  render();

  const find = (what: string, match: (element: ReactElement<Props>) => boolean): Props => {
    const element = elements.find(match);
    if (!element) throw new Error(`the screen has no ${what}`);
    return element.props;
  };
  const press = (label: string) =>
    (find(label, ({ props: { children, onClick } }) => children === label && !!onClick).onClick as () => void)();
  const header = () => find("header", ({ props: its }) => "wordmark" in its) as never as {
    wordmark: { onClick(event: object): void };
    action: { onClick(): void };
  };

  return {
    onNext,
    draft: () => draft,
    press,
    /** One character at a time, as a keyboard does. */
    type(field: "letter-name" | "letter", text: string) {
      for (let end = 1; end <= text.length; end++) this.fill(field, text.slice(0, end));
    },
    fill(field: "letter-name" | "letter", value: string) {
      const { onChange } = find(field, ({ props: its }) => its.name === field);
      (onChange as (event: object) => void)({ target: { value } });
    },
    pressLeave: () => header().action.onClick(),
    pressWordmark: () => header().wordmark.onClick({ button: 0, preventDefault() {} }),
    dialog: () => find("dialog", ({ type }) => type === LeaveDialog) as never as LeaveDialogProps,
    /** What the writer sees now, by React's own renderer. */
    html: () => renderToStaticMarkup(<LetterScreen {...props()} />),
    showsProblem: () => elements.some(({ props: its }) => its["aria-invalid"] === true),
    unmount: () => slots.forEach((slot) => slot.cleanup?.()),
  };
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

  for (const exit of [screen.pressLeave, screen.pressWordmark, page.pressBack]) {
    exit();
    expect(screen.dialog().open).toBe(true);
    screen.dialog().onKeep();
    expect(screen.dialog().open).toBe(false);
  }
  page.fire(new Event("beforeunload", { cancelable: true }));
  expect(screen.draft()).toMatchObject({ name: NAME, text: LETTER });
  expect(screen.html()).toContain(LETTER);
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
    if (way === "home") expect(fake.router.replace.mock.calls).toEqual([["/"]]);
    else expect(page.index()).toBe(0);
    expect(used).toEqual([]);
    expect(logged).toEqual([]);
    // Every address and history entry, and every address given to the router.
    expect(page.pushes).toHaveLength(1);
    const traces = JSON.stringify([
      page.entries,
      page.pushes,
      fake.router.push.mock.calls,
      fake.router.replace.mock.calls,
    ]);
    for (const word of [NAME, ...LETTER.split(" ").filter((part) => part.length > 3)]) {
      expect(decodeURIComponent(traces)).not.toContain(word);
    }
  });

  it("has no form around the fields, and no button that submits", () => {
    const html = mount().html();
    expect(html).toContain('name="letter-name"');
    expect(html).toContain('name="letter"');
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
  /** This folder, and what the screen brings in from others. */
  const files = [...new Set([...WRITE_SOURCES, ...reachedFrom("components/write/LetterScreen.tsx")])]
    .filter((path) => !path.endsWith(".css"));

  it("is read from this folder and the ones it uses", () => {
    expect(files).toEqual(
      expect.arrayContaining([
        "components/write/LetterField.tsx",
        "components/write/LetterScreen.tsx",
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
