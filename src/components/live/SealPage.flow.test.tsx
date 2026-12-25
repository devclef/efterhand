// The moves between the steps of /seal (spec 22, task 11): what is typed is
// kept on every one, and every way out asks first. The page runs without a DOM
// (`write/fake-hooks.test-data.ts`). The screens are not drawn: the tests call
// the props the page gives them, and the screens' own tests cover the rest.

import type * as ReactModule from "react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SealState } from "./seal-machine";
import type { SealDraft } from "./seal-runner";

const stub = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  seal: { tag: "write" } as SealState,
  sealDraft: null as SealDraft | null,
  figures: "loading" as "loading" | "failed",
  startStep: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => stub.router }));
vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);
vi.mock("./useCryptoModule", () => ({ useCryptoModule: () => null }));
vi.mock("./prf-hint", async (original) => ({ ...(await original<object>()), usePrfHint: () => null }));
vi.mock("@/components/reveal/figures-api", async (original) => ({
  ...(await original<object>()),
  useFigures: () => ({ status: stub.figures }),
}));
vi.mock("./stepper/step-start", () => ({ startStep: stub.startStep }));
vi.mock("./useSealFlow", () => ({
  useSealFlow: (_deps: unknown, draft: SealDraft) => {
    stub.sealDraft = draft;
    const nothing = () => {};
    return {
      state: stub.seal,
      onCreatePress: nothing,
      onConfirmPress: nothing,
      onExistingPress: nothing,
      onFallbackStart: nothing,
      onBackupOnlyStart: () => false,
      onFallbackSealPress: nothing,
      onFallbackDecline: nothing,
      onRetry: nothing,
      getBackupKeyText: () => "KEY",
    };
  },
}));

import { LeaveDialog, type LeaveDialogProps } from "@/components/shell/LeaveDialog";
import { runScreen, type Props } from "@/components/write/fake-hooks.test-data";
import { fakePage, linkPress, type FakePage } from "@/components/write/fake-page";
import { LetterScreen, type LetterScreenProps } from "@/components/write/LetterScreen";
import { NumbersScreen, type NumbersScreenProps } from "@/components/write/NumbersScreen";
import { QuestionsScreen, type QuestionsScreenProps } from "@/components/write/QuestionsScreen";

import { SealPage } from "./SealPage";
import { canGoBack, type StepperStep } from "./stepper/live-steps";
import { LiveStepper, type LiveStepperProps } from "./stepper/LiveStepper";
import { WriteForm } from "./WriteForm";

type FormProps = Parameters<typeof WriteForm>[0];

const OWN = { name: "Bread", value: "4", unit: "euros", region: "Oslo", period: "2026-11" };
const MEMORY = { occasion: null, appliedQuestions: ["Applied"] };
const OPENS = "2028-05-01";
const FAILURES: SealState[] = [
  { tag: "cancelled" },
  { tag: "failed", kind: "server", passkeyCreated: false },
  { tag: "cannot_lock", passkeyCreated: false },
  { tag: "fallback_key", origin: "seal_step", passkeyCreated: false },
];

let page: FakePage;

beforeEach(() => {
  page = fakePage();
  vi.stubGlobal("window", page);
  Object.assign(stub, { seal: { tag: "write" }, sealDraft: null, figures: "loading" });
  vi.clearAllMocks();
});
afterEach(() => vi.unstubAllGlobals());

/** The elements the Seal step draws, through its fragments. */
function drawn(node: unknown): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap(drawn);
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const element = node as ReactElement<Props>;
  return [element, ...drawn(element.props.children)];
}

function mount() {
  const screen = runScreen(() => SealPage({ rpId: "letters.test", appOrigin: "https://letters.test" }), []);
  const propsOf = <P,>(type: unknown) => screen.find(String(type), (el) => el.type === type) as P;
  const shows = (type: unknown) => screen.has((el) => el.type === type);

  const letter = () => propsOf<LetterScreenProps>(LetterScreen);
  const questions = () => propsOf<QuestionsScreenProps>(QuestionsScreen);
  const numbers = () => propsOf<NumbersScreenProps>(NumbersScreen);
  const sealStep = () => {
    const { state, dispatch, renderStep } = propsOf<LiveStepperProps>(LiveStepper);
    return drawn(
      renderStep({
        step: state.step,
        draft: state.draft,
        dispatchDraft: (event) => dispatch({ type: "DRAFT", event }),
        next: () => dispatch({ type: "NEXT" }),
        back: () => dispatch({ type: "BACK" }),
        canGoBack: canGoBack(state.step, state.sealed),
      }),
    );
  };
  const form = () => {
    const found = sealStep().find((el) => el.type === WriteForm);
    if (!found) throw new Error("the Seal step has no form");
    return found.props as unknown as FormProps;
  };
  const step = (): StepperStep => {
    if (shows(LetterScreen)) return "letter";
    if (shows(QuestionsScreen)) return "questions";
    if (shows(NumbersScreen)) return "numbers";
    return propsOf<LiveStepperProps>(LiveStepper).state.step;
  };
  return {
    letter,
    questions,
    numbers,
    form,
    step,
    shows,
    /** The seal flow reports another state. */
    seal(state: SealState) {
      stub.seal = state;
      screen.render();
    },
    dialog: () => propsOf<LeaveDialogProps>(LeaveDialog),
    leaving: () =>
      propsOf<LetterScreenProps>({ letter: LetterScreen, questions: QuestionsScreen, numbers: NumbersScreen }[
        step() as "letter"
      ]).leaving,
  };
}

/** Fills everything, one part on each screen, and stops on Seal. */
function fillAll() {
  const screen = mount();
  screen.letter().onDraftChange({ type: "NAME_CHANGED", name: "Autumn" });
  screen.letter().onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
  screen.letter().onPromptMemoryChange(MEMORY);
  screen.letter().onNext();
  screen.questions().onDraftChange({ type: "QUESTION_CHANGED", index: 0, text: "Why?" });
  screen.questions().onDraftChange({ type: "ANSWER_CHANGED", index: 0, text: "Because" });
  screen.questions().onOpenNumbers();
  screen.numbers().onDraftChange({ type: "FIGURE_TOGGLED", metricId: "us-diesel" });
  screen.numbers().onDraftChange({ type: "OWN_NUMBER_TYPED", row: OWN, sealingDay: "2026-12-24" });
  screen.numbers().onDone();
  screen.questions().onNext();
  screen.form().realDate?.onChange(OPENS);
  screen.form().onBackupChoice?.("card");
  return screen;
}

const TYPED = {
  name: "Autumn",
  text: "Dear me",
  questions: ["Why?"],
  answers: ["Because"],
  metricIds: ["us-diesel"],
  selfReported: [OWN],
  backupChoice: "card",
};

describe("moving between the steps", () => {
  it("goes Letter, Questions, Numbers and back, Seal, and Back from Seal to Questions", () => {
    const screen = mount();
    expect(screen.step()).toBe("letter");
    screen.letter().onNext();
    expect(screen.step()).toBe("questions");
    screen.questions().onOpenNumbers();
    expect(screen.step()).toBe("numbers");
    screen.numbers().onDone();
    expect(screen.step()).toBe("questions");
    screen.questions().onNext();
    expect(screen.step()).toBe("seal");
    screen.form().onBack?.();
    expect(screen.step()).toBe("questions");
    screen.questions().onBack();
    expect(screen.step()).toBe("letter");
  });

  it("keeps everything typed on every move back and forth", () => {
    const screen = fillAll();
    const kept = () => {
      expect(screen.form()).toMatchObject({ text: TYPED.text, backupChoice: "card", realDate: { value: OPENS } });
      screen.form().onBack?.();
      expect(screen.questions().draft).toMatchObject(TYPED);
      screen.questions().onOpenNumbers();
      expect(screen.numbers().draft).toMatchObject(TYPED);
      screen.numbers().onDone();
      screen.questions().onBack();
      expect(screen.letter().draft).toMatchObject(TYPED);
      expect(screen.letter().promptMemory).toEqual(MEMORY);
      screen.letter().onNext();
      expect(screen.questions().draft).toMatchObject(TYPED);
      screen.questions().onNext();
    };
    kept();
    kept();
  });

  it.each(FAILURES)("keeps everything after $tag", (failure) => {
    const screen = fillAll();
    screen.seal(failure);
    expect(() => screen.form()).toThrow();
    screen.seal({ tag: "write" });
    expect(screen.form().realDate?.value).toBe(OPENS);
    screen.form().onBack?.();
    expect(screen.questions().draft).toMatchObject(TYPED);
  });

  it("offers no Back once a passkey prompt has started", () => {
    const screen = fillAll();
    screen.seal({ tag: "creating" });
    expect(screen.form().onBack).toBeUndefined();
  });

  it("starts each new step at its heading, and takes no focus on load", () => {
    const screen = mount();
    expect(stub.startStep).not.toHaveBeenCalled();
    const moves = [
      () => screen.letter().onNext(),
      () => screen.questions().onOpenNumbers(),
      () => screen.numbers().onDone(),
      () => screen.questions().onNext(),
      () => screen.form().onBack?.(),
      () => screen.questions().onBack(),
    ];
    moves.forEach((move, i) => {
      move();
      expect(stub.startStep).toHaveBeenCalledTimes(i + 1);
      expect(stub.startStep).toHaveBeenLastCalledWith(expect.anything(), page);
    });
    // Typing is not a move.
    screen.letter().onDraftChange({ type: "TEXT_CHANGED", text: "a" });
    expect(stub.startStep).toHaveBeenCalledTimes(moves.length);
  });

  it("hands the name over with the letter, and red wax", () => {
    fillAll();
    expect(stub.sealDraft).toMatchObject({
      name: "Autumn",
      wax: "red",
      text: "Dear me",
      answers: ["Because"],
      opensOn: OPENS,
    });
  });
});

describe("figures that did not load", () => {
  it.each(["loading", "failed"] as const)("do not block the way to Seal (%s)", (status) => {
    stub.figures = status;
    const screen = mount();
    screen.letter().onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
    screen.letter().onNext();
    expect(screen.questions().figures).toBeNull();
    screen.questions().onOpenNumbers();
    expect(screen.numbers().figures).toEqual({ status });
    screen.numbers().onDone();
    screen.questions().onNext();
    expect(screen.step()).toBe("seal");
    expect(screen.form().text).toBe("Dear me");
  });
});

describe("leaving", () => {
  const plainPress = { button: 0, preventDefault() {} };
  const wentHome = () => [...stub.router.push.mock.calls, ...stub.router.replace.mock.calls];
  const unloadAsks = () => {
    const event = new Event("beforeunload", { cancelable: true });
    page.fire(event);
    return event.defaultPrevented;
  };
  const oldWordmark = () => page.fire(linkPress("https://letters.test/", { wordmark: true }));

  /** Every way out asks, and the writer stays with the text. */
  function asksAtEveryExit(screen: ReturnType<typeof mount>, exits: (() => void)[]) {
    const step = screen.step();
    for (const exit of exits) {
      exit();
      expect(screen.shows(LeaveDialog) ? screen.dialog().open : screen.leaving().dialog.open).toBe(true);
      (screen.shows(LeaveDialog) ? screen.dialog() : screen.leaving().dialog).onKeep();
      page.settle();
      expect(screen.step()).toBe(step);
    }
    expect(unloadAsks()).toBe(true);
    expect(wentHome()).toEqual([]);
    expect(page.index()).toBe(page.entries.length - 1);
  }

  it("asks for Leave, the wordmark and back on each writing screen", () => {
    const screen = mount();
    const exits = [
      () => screen.leaving().action.onClick({} as never),
      () => screen.leaving().wordmark.onClick?.(plainPress as never),
      page.pressBack,
    ];
    screen.letter().onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
    asksAtEveryExit(screen, exits);
    screen.letter().onNext();
    asksAtEveryExit(screen, exits);
    screen.questions().onOpenNumbers();
    asksAtEveryExit(screen, exits);
    expect(screen.numbers().draft.text).toBe("Dear me");
  });

  it("asks for the old wordmark and back on Seal and on every failure screen", () => {
    const screen = fillAll();
    asksAtEveryExit(screen, [oldWordmark, page.pressBack]);
    for (const failure of FAILURES) {
      screen.seal(failure);
      asksAtEveryExit(screen, [oldWordmark, page.pressBack]);
    }
  });

  it("goes home from Seal when the writer says so", () => {
    const screen = fillAll();
    oldWordmark();
    screen.dialog().onLeave();
    expect(wentHome()).toEqual([["/"]]);
    expect(unloadAsks()).toBe(false);
  });

  it("asks nothing while nothing is typed", () => {
    const screen = mount();
    screen.letter().onNext();
    expect(unloadAsks()).toBe(false);
    screen.leaving().action.onClick({} as never);
    expect(screen.leaving().dialog.open).toBe(false);
    expect(wentHome()).toEqual([["/"]]);
  });

  it("asks nothing once the letter is sealed", () => {
    const screen = fillAll();
    screen.seal({ tag: "sealed" } as SealState);
    expect(screen.step()).toBe("sealed");
    expect(unloadAsks()).toBe(false);
    const press = linkPress("https://letters.test/", { wordmark: true });
    page.fire(press);
    expect(press.defaultPrevented).toBe(false);
    expect(screen.dialog().open).toBe(false);
    // The extra history entry is passed over, so one press of Back leaves.
    page.pressBack();
    expect(screen.dialog().open).toBe(false);
    expect(page.index()).toBe(0);
  });
});
