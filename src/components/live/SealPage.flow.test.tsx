// The moves between the screens of /seal (spec 22, tasks 11 and 13): what is typed is
// kept on every one, and every way out asks first. The page runs without a DOM
// (`write/fake-hooks.test-data.ts`). The screens are not drawn: the tests call
// the props the page gives them, and the screens' own tests cover the rest.

import type * as ReactModule from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FiguresState } from "@/components/reveal/figures-api";

import type { SealState } from "./seal-machine";
import type { SealDraft } from "./seal-runner";

const stub = vi.hoisted(() => ({
  router: { push: vi.fn(), replace: vi.fn() },
  seal: { tag: "write" } as SealState,
  sealDraft: null as SealDraft | null,
  figures: { status: "loading" } as FiguresState,
  crypto: {} as object | null,
  key: null as string | null,
  flow: { onCreatePress: vi.fn(), onExistingPress: vi.fn(), onConfirmPress: vi.fn(), onRetry: vi.fn(), onFallbackStart: vi.fn() },
  startStep: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => stub.router }));
vi.mock("react-dom", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReactDom(await original<object>()),
);
vi.mock("react", async (original) =>
  (await import("@/components/write/fake-hooks.test-data")).fakeReact(await original<typeof ReactModule>()),
);
vi.mock("./useCryptoModule", () => ({ useCryptoModule: () => stub.crypto }));
vi.mock("@/components/reveal/figures-api", async (original) => ({
  ...(await original<object>()),
  useFigures: () => stub.figures,
}));
vi.mock("./stepper/step-start", () => ({ startStep: stub.startStep }));
vi.mock("./useSealFlow", () => ({
  useSealFlow: (_deps: unknown, draft: SealDraft) => {
    stub.sealDraft = draft;
    const nothing = () => {};
    return {
      state: stub.seal,
      ...stub.flow,
      onBackupOnlyStart: () => false,
      onFallbackSealPress: nothing,
      onFallbackDecline: nothing,
      getBackupKeyText: () => stub.key,
    };
  },
}));

import { figuresResponseFrom } from "@/components/reveal/figures-stub.test-data";
import { markLettersOpened, resetVisitForTests } from "@/components/letters/visit";
import { LeaveDialog, type LeaveDialogProps } from "@/components/shell/LeaveDialog";
import { Tick, type TickProps } from "@/components/shell/Tick";
import { runScreen } from "@/components/write/fake-hooks.test-data";
import type { Leaving } from "@/components/write/use-leaving";
import { fakePage, type FakePage } from "@/components/write/fake-page";
import { BackupOnlyScreen } from "@/components/write/BackupOnlyScreen";
import { ConfirmScreen, type ConfirmScreenProps } from "@/components/write/ConfirmScreen";
import { WRITE_COPY } from "@/components/write/copy";
import { FailedScreen, type FailedScreenProps } from "@/components/write/FailedScreen";
import { LetterScreen, type LetterScreenProps } from "@/components/write/LetterScreen";
import { NumbersScreen, type NumbersScreenProps } from "@/components/write/NumbersScreen";
import { QuestionsScreen, type QuestionsScreenProps } from "@/components/write/QuestionsScreen";
import { SealScreen, type SealScreenProps, type SealStage } from "@/components/write/SealScreen";
import { SealedScreen, type SealedScreenProps } from "@/components/write/SealedScreen";
import { formatLongDate } from "@/components/ui/letter-date";
import { DEMO_FIGURES } from "@/lib/figures/demo";

import { sealingTimeZone } from "./real-opening";
import { SealPage } from "./SealPage";
import type { StepperStep } from "./stepper/live-steps";
import { LiveStepper } from "./stepper/LiveStepper";

const OWN = { name: "Bread", value: "4", unit: "euros", region: "Oslo", period: "2026-11" };
const MEMORY = { occasion: null, appliedQuestions: ["Applied"] };
const OPENS = "2028-05-01";
const NOW = Date.parse("2026-12-24T12:00:00Z");
const SEALED: Extract<SealState, { tag: "sealed" }> = {
  tag: "sealed",
  letterId: "letter-1",
  sealedAt: "2026-12-24T12:00:00.000Z",
  opensAt: "2028-05-01T00:00:00.000Z",
  offsetMs: 0,
  factors: "passkey",
  envelopeHash: "3f".repeat(32),
  onShelf: true,
};
/** Every state that shows Nothing was sealed. */
const FAILURES: SealState[] = [
  { tag: "cancelled" },
  { tag: "cancelled", askedForExisting: true },
  { tag: "cannot_lock", passkeyCreated: false },
  { tag: "cannot_lock", passkeyCreated: true },
  ...(["network", "server", "busy", "clock", "too_early", "invalid_date"] as const).map(
    (kind): SealState => ({ tag: "failed", kind, passkeyCreated: false }),
  ),
  { tag: "failed", kind: "missing_then", metricId: "us-diesel", passkeyCreated: false },
];
/** Backup key only, from each failure that offers it. */
const BACKUP_ONLY: SealState[] = [
  { tag: "fallback_key", origin: "cannot_lock", passkeyCreated: false },
  { tag: "fallback_key", origin: "cancelled", passkeyCreated: false },
];
const named = (states: SealState[]) => states.map((state) => [JSON.stringify(state), state] as const);

let page: FakePage;
let now: number;

beforeEach(() => {
  page = fakePage();
  now = NOW;
  vi.stubGlobal("window", page);
  Object.assign(stub, { seal: { tag: "write" }, sealDraft: null, figures: { status: "loading" }, crypto: {}, key: null });
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetVisitForTests();
});

/** `inside` are the screens to look into as well. */
function mount(inside: Parameters<typeof runScreen>[1] = []) {
  const screen = runScreen(() => SealPage({ rpId: "letters.test", appOrigin: "https://letters.test", deps: { nowMs: () => now } }), inside);
  const propsOf = <P,>(type: unknown) => screen.find(String(type), (el) => el.type === type) as P;
  const shows = (type: unknown) => screen.has((el) => el.type === type);

  const letter = () => propsOf<LetterScreenProps>(LetterScreen);
  const questions = () => propsOf<QuestionsScreenProps>(QuestionsScreen);
  const numbers = () => propsOf<NumbersScreenProps>(NumbersScreen);
  const seal = () => propsOf<SealScreenProps>(SealScreen);
  const step = (): StepperStep => {
    if (shows(LetterScreen)) return "letter";
    if (shows(QuestionsScreen)) return "questions";
    if (shows(NumbersScreen)) return "numbers";
    if (shows(SealedScreen)) return "sealed";
    if ([SealScreen, ConfirmScreen, FailedScreen, BackupOnlyScreen].some(shows)) return "seal";
    throw new Error("no screen of the new look shows");
  };
  return {
    letter,
    questions,
    numbers,
    seal,
    confirm: () => propsOf<ConfirmScreenProps>(ConfirmScreen),
    sealed: () => propsOf<SealedScreenProps>(SealedScreen),
    press: screen.press,
    step,
    shows,
    /** The seal flow reports another state. */
    flow(state: SealState) {
      stub.seal = state;
      screen.render();
    },
    failed: () => propsOf<FailedScreenProps>(FailedScreen),
    /** The writer ticks "I have saved this key" on Sealed. */
    tickKeySaved() {
      const { onChange } = propsOf<TickProps>(Tick);
      onChange?.({ target: { checked: true } } as never);
    },
    dialog: () => propsOf<LeaveDialogProps>(LeaveDialog),
    leaving: () =>
      screen.find("screen with a way out", ({ props }) => "leaving" in props).leaving as Leaving,
  };
}

/** Goes straight to Seal. */
function fillToSeal() {
  const screen = mount();
  screen.letter().onNext();
  screen.questions().onNext();
  return screen;
}

/** Fills everything, one part on each screen, and stops on Seal. */
function fillAll(inside?: Parameters<typeof mount>[0]) {
  const screen = mount(inside);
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
  screen.seal().onOpensOnChange(OPENS);
  screen.seal().onWaxChange("blue");
  screen.seal().onBackupChange("none-understood");
  screen.seal().onExistingPasskeyChange(true);
  return screen;
}

const TYPED = {
  name: "Autumn",
  text: "Dear me",
  questions: ["Why?"],
  answers: ["Because"],
  metricIds: ["us-diesel"],
  selfReported: [OWN],
  backupChoice: "skip",
};
const PICKED = { opensOn: OPENS, wax: "blue", backup: "none-understood", existingPasskey: true, problem: "" };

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
    screen.seal().onBack();
    expect(screen.step()).toBe("questions");
    screen.questions().onBack();
    expect(screen.step()).toBe("letter");
  });

  it("keeps everything typed on every move back and forth", () => {
    const screen = fillAll();
    const kept = () => {
      expect(screen.seal()).toMatchObject(PICKED);
      screen.seal().onBack();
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

  it.each(named([...FAILURES, ...BACKUP_ONLY]))("keeps everything after %s", (_name, failure) => {
    stub.key = "AAAA-BBBB";
    const screen = fillAll();
    screen.flow(failure);
    expect(screen.shows(SealScreen)).toBe(false);
    expect(screen.step()).toBe("seal");
    screen.flow({ tag: "write" });
    expect(screen.seal()).toMatchObject({ ...PICKED, stage: { kind: "ready" } });
    screen.seal().onBack();
    expect(screen.questions().draft).toMatchObject(TYPED);
  });

  it("starts each new step at its heading, and takes no focus on load", () => {
    const screen = mount();
    expect(stub.startStep).not.toHaveBeenCalled();
    const moves = [
      () => screen.letter().onNext(),
      () => screen.questions().onOpenNumbers(),
      () => screen.numbers().onDone(),
      () => screen.questions().onNext(),
      () => screen.seal().onBack(),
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

  it("starts the failure, Confirm, stored and Sealed screens at their heading too, once each", () => {
    const screen = fillAll();
    stub.startStep.mockClear();
    const flow: [SealState, number][] = [
      [{ tag: "creating" }, 0],
      [{ tag: "created" }, 1],
      [{ tag: "confirming" }, 2],
      [{ tag: "cannot_lock", passkeyCreated: true }, 3],
      [{ tag: "fallback_key", origin: "cannot_lock", passkeyCreated: true }, 4],
      [{ tag: "preparing" }, 5],
      [{ tag: "sealing" }, 5],
      // The Seal screen moves the focus to its own news.
      [SEALED, 5],
    ];
    for (const [state, calls] of flow) {
      screen.flow(state);
      expect(stub.startStep, state.tag).toHaveBeenCalledTimes(calls);
    }
    screen.seal().onContinue();
    expect(stub.startStep).toHaveBeenCalledTimes(6);
  });
});

describe("the Seal screen", () => {
  it("starts with 1 year, red wax, a backup key and a new passkey", () => {
    const screen = fillToSeal();
    expect(screen.seal()).toMatchObject({
      stage: { kind: "ready" },
      loaded: true,
      opensOn: "2027-12-24",
      wax: "red",
      backup: "key",
      existingPasskey: false,
    });
    expect(stub.sealDraft).toMatchObject({ wax: "red", backupCard: true, opensOn: "2027-12-24" });
  });

  it("starts with the passkey the writer has, when they opened Your letters in this visit", () => {
    markLettersOpened();
    expect(fillToSeal().seal().existingPasskey).toBe(true);
  });

  it("hands over the name, the letter and everything picked", () => {
    fillAll();
    expect(stub.sealDraft).toMatchObject({
      name: "Autumn",
      wax: "blue",
      text: "Dear me",
      answers: ["Because"],
      opensOn: OPENS,
      backupCard: false,
    });
  });

  it("maps the two boxes to the draft's choice, and back", () => {
    const screen = fillAll();
    for (const [plan, backupCard] of [["key", true], ["none", false], ["none-understood", false]] as const) {
      screen.seal().onBackupChange(plan);
      expect(screen.seal().backup).toBe(plan);
      expect(stub.sealDraft?.backupCard).toBe(backupCard);
    }
  });

  it("gives each press to its own way to seal", () => {
    const screen = fillAll();
    screen.seal().onCreatePress();
    expect(stub.flow.onCreatePress).toHaveBeenCalledOnce();
    expect(stub.flow.onExistingPress).not.toHaveBeenCalled();
    screen.seal().onExistingPress();
    expect(stub.flow.onExistingPress).toHaveBeenCalledOnce();
  });

  it.each<[SealState["tag"], SealStage["kind"]]>([
    ["creating", "waiting"],
    ["using_existing", "waiting"],
    ["confirming", "waiting"],
    ["preparing", "sealing"],
    ["sealing", "sealing"],
  ])("stays pressed in %s and says it is %s", (tag, kind) => {
    const screen = fillAll();
    screen.flow({ tag } as SealState);
    expect(screen.seal()).toMatchObject({ stage: { kind }, wax: "blue" });
  });

  it("shows Confirm between the two prompts, in the picked colour", () => {
    const screen = fillAll();
    screen.flow({ tag: "created" });
    expect(screen.shows(SealScreen)).toBe(false);
    expect(screen.confirm().wax).toBe("blue");
    screen.confirm().onConfirm();
    expect(stub.flow.onConfirmPress).toHaveBeenCalledOnce();
  });

  it("says why it can't seal yet: code still loading, a letter with a gap", () => {
    stub.crypto = null;
    const screen = fillToSeal();
    expect(screen.seal()).toMatchObject({ loaded: false, problem: WRITE_COPY.letterEmpty });
    screen.seal().onBack();
    screen.questions().onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
    screen.questions().onNext();
    expect(screen.seal().problem).toBe(WRITE_COPY.answerMissing.replace("{n}", "1"));
  });

  it("gives the screen the time of each draw, so a date can become too early", () => {
    const screen = fillAll();
    now += 86_400_000;
    screen.flow({ tag: "write" });
    expect(screen.seal().nowMs).toBe(NOW + 86_400_000);
  });
});

describe("the figures of a press", () => {
  const ready: FiguresState = { status: "ready", figures: figuresResponseFrom(DEMO_FIGURES) };
  const count = () => stub.sealDraft?.figures.series.size;

  it.each(["onCreatePress", "onExistingPress"] as const)("%s freezes them until Try again", (press) => {
    const screen = fillAll();
    expect(count()).toBe(0);
    screen.seal()[press]();
    stub.figures = ready;
    screen.flow({ tag: "creating" });
    expect(count()).toBe(0);
    screen.flow({ tag: "cancelled" });
    expect(count()).toBe(0);
    screen.failed().onRetry();
    screen.flow({ tag: "write" });
    expect(stub.flow.onRetry).toHaveBeenCalledOnce();
    expect(count()).toBeGreaterThan(0);
  });

  it("freezes nothing on a press before the code has loaded", () => {
    stub.crypto = null;
    const screen = fillAll();
    screen.seal().onCreatePress();
    stub.figures = ready;
    screen.flow({ tag: "write" });
    expect(count()).toBeGreaterThan(0);
  });
});

describe("the buttons of Nothing was sealed", () => {
  const PROMPTS = ["onCreatePress", "onExistingPress", "onConfirmPress"] as const;
  /** The flow goes back to write on a retry, as the real one does. */
  function failWith(state: SealState) {
    const screen = fillAll();
    screen.flow(state);
    stub.flow.onRetry.mockImplementationOnce(() => screen.flow({ tag: "write" }));
    return screen;
  }

  it.each(named(FAILURES))("shows the state and the picked colour, once, at its heading: %s", (_name, state) => {
    const screen = fillAll();
    stub.startStep.mockClear();
    screen.flow(state);
    expect(screen.failed()).toMatchObject({ state, wax: "blue" });
    expect(screen.shows(LiveStepper)).toBe(false);
    expect(stub.startStep).toHaveBeenCalledTimes(1);
  });

  it.each(named(FAILURES))("goes back to Seal with everything kept: %s", (_name, state) => {
    const screen = failWith(state);
    stub.startStep.mockClear();
    screen.failed().onRetry();
    expect(stub.flow.onRetry).toHaveBeenCalledOnce();
    expect(screen.seal()).toMatchObject({ ...PICKED, stage: { kind: "ready" } });
    expect(stub.startStep).toHaveBeenCalledTimes(1);
    screen.seal().onBack();
    expect(screen.questions().draft).toMatchObject(TYPED);
    for (const prompt of PROMPTS) expect(stub.flow[prompt]).not.toHaveBeenCalled();
  });

  it("sets Seal for a new passkey, and opens no prompt by itself", () => {
    const screen = failWith({ tag: "cancelled", askedForExisting: true });
    screen.failed().onNewPasskey();
    expect(screen.seal()).toMatchObject({ ...PICKED, existingPasskey: false, stage: { kind: "ready" } });
    for (const prompt of PROMPTS) expect(stub.flow[prompt]).not.toHaveBeenCalled();
  });

  it("goes to Numbers with everything kept, and from there on to Seal", () => {
    const screen = failWith({ tag: "failed", kind: "missing_then", metricId: "us-diesel", passkeyCreated: true });
    stub.startStep.mockClear();
    screen.failed().onChangeNumbers();
    expect(stub.flow.onRetry).toHaveBeenCalledOnce();
    expect(screen.step()).toBe("numbers");
    expect(screen.numbers().draft).toMatchObject(TYPED);
    expect(stub.startStep).toHaveBeenCalled();
    screen.numbers().onDone();
    screen.questions().onNext();
    expect(screen.seal()).toMatchObject({ ...PICKED, stage: { kind: "ready" } });
  });

  it("starts the backup key, and nothing else", () => {
    const screen = fillAll();
    screen.flow({ tag: "cancelled" });
    screen.failed().onBackupKey();
    expect(stub.flow.onFallbackStart).toHaveBeenCalledOnce();
    for (const call of [...PROMPTS, "onRetry"] as const) expect(stub.flow[call]).not.toHaveBeenCalled();
  });
});

describe("the stored letter", () => {
  it("stays on Seal with its pattern, in the picked colour, until Continue", () => {
    const screen = fillAll();
    screen.flow({ tag: "sealing" });
    expect(screen.seal().stage).toEqual({ kind: "sealing" });
    screen.flow(SEALED);
    expect(screen.seal()).toMatchObject({
      stage: { kind: "stored", envelopeHash: SEALED.envelopeHash },
      wax: "blue",
      opensOn: OPENS,
    });
    // The words are gone from the page's memory, and there is no way back.
    expect(stub.sealDraft).toMatchObject({ name: "", text: "" });
    screen.seal().onBack();
    expect(screen.step()).toBe("seal");

    screen.seal().onContinue();
    expect(screen.step()).toBe("sealed");
    expect(screen.shows(LiveStepper)).toBe(false);
    expect(screen.sealed()).toMatchObject({
      state: SEALED,
      name: "Autumn",
      wax: "blue",
      timeZone: sealingTimeZone().timeZone,
      appOrigin: "https://letters.test",
      backupKeyText: null,
    });
  });

  it("names an unnamed letter for the day it was sealed, not the day it is shown", () => {
    const screen = fillAll();
    screen.flow({ tag: "write" });
    screen.seal().onBack();
    screen.questions().onDraftChange({ type: "NAME_CHANGED", name: "  " });
    screen.questions().onNext();
    screen.flow(SEALED);
    now += 5 * 86_400_000;
    screen.seal().onContinue();
    const day = formatLongDate(new Date(SEALED.sealedAt), sealingTimeZone().timeZone);
    expect(screen.sealed().name).toBe(`Letter of ${day}`);
  });

  it("shows the new name of a letter that was renamed after a failure", () => {
    const screen = fillAll();
    screen.flow({ tag: "sealing" });
    screen.flow({ tag: "failed", kind: "server", passkeyCreated: false });
    screen.failed().onRetry();
    screen.flow({ tag: "write" });
    screen.seal().onBack();
    screen.questions().onDraftChange({ type: "NAME_CHANGED", name: " Winter " });
    screen.questions().onNext();
    screen.flow({ tag: "sealing" });
    screen.flow(SEALED);
    screen.seal().onContinue();
    expect(screen.sealed().name).toBe("Winter");
  });

  it("puts the name in no address and no history entry", () => {
    const screen = fillAll();
    screen.flow(SEALED);
    screen.seal().onContinue();
    screen.sealed().leaving.goTo("/letters");
    expect(screen.sealed().name).toBe("Autumn");
    const traces = [page.entries, page.pushes, page.loads, stub.router.push.mock.calls, stub.router.replace.mock.calls];
    expect(JSON.stringify(traces)).not.toContain("Autumn");
  });
});

describe("figures that did not load", () => {
  it.each(["loading", "failed"] as const)("do not block the way to Seal (%s)", (status) => {
    stub.figures = { status };
    const screen = mount();
    screen.letter().onDraftChange({ type: "TEXT_CHANGED", text: "Dear me" });
    screen.letter().onNext();
    expect(screen.questions().figures).toBeNull();
    screen.questions().onOpenNumbers();
    expect(screen.numbers().figures).toEqual({ status });
    screen.numbers().onDone();
    screen.questions().onNext();
    expect(screen.step()).toBe("seal");
    expect(stub.sealDraft?.text).toBe("Dear me");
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

  it("asks for the wordmark and back on Seal and on Confirm", () => {
    const screen = fillAll();
    const exits = [() => screen.leaving().wordmark.onClick?.(plainPress as never), page.pressBack];
    for (const tag of ["write", "creating", "created", "sealing"] as const) {
      screen.flow({ tag } as SealState);
      asksAtEveryExit(screen, exits);
      // One dialog, inside the screen's own data-look root.
      expect(screen.shows(LeaveDialog)).toBe(false);
    }
  });

  it("asks for the wordmark and back on every failure and Backup key only", () => {
    stub.key = "AAAA-BBBB";
    const screen = fillAll();
    const exits = [() => screen.leaving().wordmark.onClick?.(plainPress as never), page.pressBack];
    for (const failure of [...FAILURES, ...BACKUP_ONLY]) {
      screen.flow(failure);
      asksAtEveryExit(screen, exits);
      // One dialog, inside the screen's own data-look root.
      expect(screen.shows(LeaveDialog)).toBe(false);
    }
  });

  it("goes home from a failure when the writer says so", () => {
    const screen = fillAll();
    screen.flow({ tag: "cancelled" });
    screen.leaving().wordmark.onClick?.(plainPress as never);
    screen.leaving().dialog.onLeave();
    expect(wentHome()).toEqual([["/"]]);
    expect(unloadAsks()).toBe(false);
  });

  it("asks before a stored letter's only copy of its backup key is lost", () => {
    stub.key = "KEY";
    const screen = fillAll();
    screen.flow({ ...SEALED, factors: "both" });
    expect(unloadAsks()).toBe(true);
    // A full page load, so the browser asks: moving inside the site would not.
    screen.leaving().wordmark.onClick?.(plainPress as never);
    expect(page.loads).toEqual(["/"]);
    expect(wentHome()).toEqual([]);
  });

  it("still asks on Sealed until the key is said to be saved", () => {
    stub.key = "KEY";
    const screen = fillAll([SealedScreen]);
    screen.flow({ ...SEALED, factors: "both" });
    // The page's guard comes off and the screen's goes on in one go: React runs
    // the effects of a commit together, so no press can fall between them.
    expect(unloadAsks()).toBe(true);
    screen.seal().onContinue();
    expect(page.listening.filter((type) => type === "beforeunload")).toHaveLength(1);
    expect(unloadAsks()).toBe(true);
    screen.press(WRITE_COPY.saveBackupKey);
    expect(unloadAsks()).toBe(true);
    screen.tickKeySaved();
    expect(unloadAsks()).toBe(false);
  });

  it("puts the next page in place of the extra history entry after Done", () => {
    const screen = fillAll();
    expect(page.entries).toHaveLength(3);
    screen.flow(SEALED);
    screen.seal().onContinue();
    screen.sealed().leaving.goTo("/letters");
    expect(stub.router.replace.mock.calls).toEqual([["/letters"]]);
    expect(stub.router.push).not.toHaveBeenCalled();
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
    screen.flow(SEALED);
    expect(unloadAsks()).toBe(false);
    screen.seal().onContinue();
    expect(screen.step()).toBe("sealed");
    expect(unloadAsks()).toBe(false);
    screen.leaving().wordmark.onClick?.(plainPress as never);
    expect(wentHome()).toEqual([["/"]]);
    expect(screen.leaving().dialog.open).toBe(false);
    // The extra history entry is passed over, so one press of Back leaves.
    page.pressBack();
    expect(screen.leaving().dialog.open).toBe(false);
    expect(page.index()).toBe(0);
  });
});
