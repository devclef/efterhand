// The screen walk (GitHub issue #118; spec 22 design.md, "Check hooks and new layout rules").
// Each walk step reads the page root's data-screen first and drives that screen through the
// hooks below. Every page has one look, so there is no other driver.
//
// Hooks used (design.md):
//   letter       name="letter-name", name="letter", then [data-primary]
//   questions    name="question-N" and name="answer-N" (N = 1 to 3, those shown), then [data-primary]
//   seal         [data-existing-passkey] when the walk wants it switched, name="backup", then
//                press and hold [data-press]. The device asks for the passkey once or twice
//                (the second time on confirm). Once the wax is sealed, [data-primary] goes on.
//   confirm      [data-primary]
//                A backup-key walk holds the wax too: its passkey prompt has no PRF and fails.
//   failed       a backup-key walk takes "Seal with a backup key"; any other walk stops there.
//   backup-only  name="no-backup-understood" or name="key-saved", whichever the screen shows, then
//                [data-primary]. design.md lists both names for Seal, Backup key only and Sealed
//                without saying which one this screen uses. With neither, the walk stops and
//                names both.
//   sealed       "Save my backup key" when the walk opens the card, then name="key-saved"
//   waiting      "Still sealed" shows, and no name="backup-key" field
//   unlock       "Use the backup key" when the field is closed, name="backup-key", "Unlock with this key";
//                with walk.unlockWith "passkey", "Unlock with your passkey" instead; with "link",
//                only "Unlock with this key", because the card's QR link filled the field
//   remember     name="remember", one question at a time, then [data-primary]
//   reveal       "You remembered" and "You wrote" show; with walk.sealedAnswers false
//                (a format 1 letter) only "You remembered", and no "You wrote"
//
// Nothing here turns on Simulated_Mode. The passkey prompts are answered by the Chrome DevTools
// virtual authenticator the seal walk adds: CTAP2 with PRF for a passkey walk, and CTAP2 without
// PRF for a backup-key walk, so its prompt ends at once on Nothing was sealed.
//
// Exports:
//   NEW_SCREENS               every data-screen value this walk drives.
//   END_SCREENS               screens a walk ends on, after their steps run.
//   SCREEN_READ()             in-page reading: { screen, sign }.
//   pickScreenDriver(r)       { kind: "new", screen } | { kind: "none" } | { kind: "unknown", screen }.
//   screenSteps(screen, walk) the steps for one screen, as data.
//   runScreenSteps(page, s)   runs those steps with Playwright.
//   walkScreens(page, walk, options)  drives screens until `until` or an end screen.

export const NEW_SCREENS = ["letter", "questions", "seal", "confirm", "failed", "backup-only", "sealed", "waiting", "unlock", "remember", "reveal"];
export const END_SCREENS = ["sealed", "waiting", "reveal"];

// The press model needs 900 ms (SEAL_PRESS_HOLD_MS); the walk holds a little longer.
export const SCREEN_HOLD_MS = 1300;
// How long one screen may take to change after its steps. Sealing waits for the server.
export const SCREEN_CHANGE_MS = 30000;
export const SCREEN_POLL_MS = 200;
export const SCREEN_ACTION_MS = 8000;
export const UNLOCK_WITH_KEY_LABEL = "Unlock with this key";
export const UNLOCK_WITH_PASSKEY_LABEL = "Unlock with your passkey";
export const DEFAULT_REMEMBER = "Remembered for the QA walk";

// The box on Backup key only goes by one of these names.
export const BACKUP_ONLY_BOXES = ['[name="no-backup-understood"]', '[name="key-saved"]'];

const SEALED_WAX = '[data-wax="sealed"]';
const BUSY_WAX = '[data-press][data-wax="pressed"], [data-wax="sealed"]';

// The sign of a page with no [data-screen] root yet, for example while it loads.
const NO_SCREEN = "none";

/**
 * The page's screen: the data-screen of its root. `sign` changes whenever the screen, a wax
 * state or the h1 changes, so a walk sees the next question on Remember and the sealed wax on Seal.
 */
export const SCREEN_READ = () => {
  const screen = document.querySelector("[data-screen]")?.getAttribute("data-screen") ?? null;
  if (!screen) return { screen: null, sign: "none" };
  const waxes = [...document.querySelectorAll("[data-wax]")].map((el) => el.getAttribute("data-wax")).join(",");
  const h1 = (document.querySelector("h1")?.textContent ?? "").trim().slice(0, 80);
  return { screen, sign: `${screen}|${waxes}|${h1}` };
};

/** Which driver a reading gets: none yet (no data-screen), a screen's own, or unknown. */
export function pickScreenDriver(reading) {
  const screen = reading?.screen ?? null;
  if (!screen) return { kind: "none" };
  if (!NEW_SCREENS.includes(screen)) return { kind: "unknown", screen };
  return { kind: "new", screen };
}

/**
 * The steps for one new screen, as data. `walk` holds the walk's choices and texts:
 *   letterName, letter, questions [{ question, answer }], backup (keep the backup key),
 *   passkey (false: seal with the backup key only), existingPasskey, backupCard,
 *   backupKey, remember [answers], rememberAt (advanced here, one per Remember visit).
 * A step skips itself when `unless` is visible, when `when` is not, or (ifPresent) when its
 * own target is not visible. `endIfRan` ends the screen's steps after that step ran.
 */
export function screenSteps(screen, walk = {}) {
  const primary = { op: "click", sel: "[data-primary]" };
  switch (screen) {
    case "letter":
      return [
        { op: "fill", sel: '[name="letter-name"]', text: walk.letterName ?? "QA walk letter" },
        { op: "fill", sel: '[name="letter"]', text: walk.letter ?? "Written for the layout check walk." },
        primary,
      ];
    case "questions": {
      const steps = [];
      for (let n = 1; n <= 3; n += 1) {
        const q = walk.questions?.[n - 1] ?? {};
        steps.push({ op: "fill", sel: `[name="question-${n}"]`, text: q.question ?? `What is question ${n} about today?`, ifPresent: true, keep: true });
        steps.push({ op: "fill", sel: `[name="answer-${n}"]`, text: q.answer ?? `Answer ${n} for the QA walk`, ifPresent: true });
      }
      steps.push(primary);
      return steps;
    }
    case "seal": {
      // A backup-key walk (passkey: false) holds the wax too. Its virtual authenticator has no
      // PRF, so the passkey prompt fails fast with "This device cannot lock a letter with a
      // passkey" on Nothing was sealed, and that screen goes on to Backup key only.
      const steps = [];
      steps.push({ op: "existing", sel: "[data-existing-passkey]", want: walk.existingPasskey === true, ifPresent: true, unless: BUSY_WAX });
      const backup = walk.backup !== false;
      steps.push({ op: backup ? "check" : "uncheck", sel: '[name="backup"]', ifPresent: true, unless: BUSY_WAX });
      // Unticked, the Seal screen asks "I understand that a lost passkey means a lost letter."
      if (!backup) steps.push({ op: "checkAll", sel: '[data-screen] input[type="checkbox"]:not([name="backup"])', ifPresent: true, unless: BUSY_WAX });
      // The walk can read Seal with the wax pressed, while the passkey prompt is still out. The
      // prompt can then end on Nothing was sealed while these steps run, so the hold stops the
      // steps when data-screen is no longer "seal" instead of waiting for a wax that is gone.
      steps.push({ op: "hold", sel: "[data-press]", ms: SCREEN_HOLD_MS, unless: BUSY_WAX, screen: "seal" });
      steps.push({ ...primary, when: SEALED_WAX });
      return steps;
    }
    case "confirm":
      return [primary];
    case "failed":
      // "Seal with a backup key" (cannot lock) or "Seal with a backup key instead" (cancelled).
      if (walk.passkey === false) return [{ op: "click", role: "button", name: /^Seal with a backup key/i }];
      return [{ op: "fail", why: "the Seal screen showed Nothing was sealed" }];
    case "backup-only":
      return [{ op: "checkAny", sels: BACKUP_ONLY_BOXES, screen: "backup-only" }, primary];
    case "sealed": {
      const steps = [];
      if (walk.backupCard) steps.push({ op: "click", role: "button", name: "Save my backup key", ifPresent: true });
      steps.push({ op: "check", sel: '[name="key-saved"]', ifPresent: true });
      return steps;
    }
    case "waiting":
      return [
        { op: "expectText", text: "Still sealed" },
        { op: "expectAbsent", sel: '[name="backup-key"]' },
      ];
    case "unlock":
      // walk.unlockWith "passkey" presses the passkey button instead (tools/qa/product-walk.mjs).
      if (walk.unlockWith === "passkey") return [{ op: "click", role: "button", name: UNLOCK_WITH_PASSKEY_LABEL }];
      // "link": the page took the key from the link. Typing it again would hide a field left empty.
      if (walk.unlockWith === "link") return [{ op: "click", role: "button", name: UNLOCK_WITH_KEY_LABEL }];
      return [
        { op: "click", role: "button", name: "Use the backup key", ifPresent: true, unless: '[name="backup-key"]' },
        { op: "fill", sel: '[name="backup-key"]', text: walk.backupKey ?? "" },
        { op: "click", role: "button", name: UNLOCK_WITH_KEY_LABEL },
      ];
    case "remember": {
      const at = walk.rememberAt ?? 0;
      walk.rememberAt = at + 1;
      return [{ op: "fill", sel: '[name="remember"]', text: walk.remember?.[at] ?? DEFAULT_REMEMBER }, primary];
    }
    case "reveal":
      // A format 1 letter seals its questions with no answer, so its Reveal has no
      // "You wrote" side. walk.sealedAnswers false says so; unset, both are required.
      if (walk.sealedAnswers === false) {
        return [
          { op: "expectText", text: "You remembered" },
          { op: "expectAbsentText", text: "You wrote" },
        ];
      }
      return [
        { op: "expectText", text: "You remembered" },
        { op: "expectText", text: "You wrote" },
      ];
    default:
      throw new Error(`no driver for data-screen="${screen}"`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shown(page, sel) {
  return page.locator(sel).first().isVisible().catch(() => false);
}

function target(page, step) {
  if (step.role) return page.getByRole(step.role, { name: step.name, exact: typeof step.name === "string" }).first();
  return page.locator(step.sel).first();
}

/**
 * Waits up to SCREEN_ACTION_MS for a hold step's target to be visible. Returns "ready", "left"
 * when data-screen is no longer step.screen (the screen moved on by itself), or "busy" when
 * step.unless shows (the wax is already pressed or sealed). Throws, naming the selector, when
 * the screen stays but there is nothing to hold.
 */
async function holdTarget(page, loc, step) {
  const end = Date.now() + SCREEN_ACTION_MS;
  for (;;) {
    if (await loc.isVisible().catch(() => false)) return "ready";
    if (step.screen && (await readScreen(page)).screen !== step.screen) return "left";
    if (step.unless && (await shown(page, step.unless))) return "busy";
    if (Date.now() > end) throw new Error(`nothing to hold: ${step.sel} is not visible on data-screen="${step.screen ?? "?"}" after ${SCREEN_ACTION_MS / 1000} s`);
    await sleep(SCREEN_POLL_MS);
  }
}

/**
 * Ticks every box of a checkAny step that shows, and waits up to SCREEN_ACTION_MS for the first.
 * Throws, naming every selector, when none shows.
 */
async function checkAny(page, step) {
  const end = Date.now() + SCREEN_ACTION_MS;
  for (;;) {
    let ticked = 0;
    for (const sel of step.sels) {
      if (!(await shown(page, sel))) continue;
      await page.locator(sel).first().check({ timeout: SCREEN_ACTION_MS });
      ticked += 1;
    }
    if (ticked > 0) return;
    if (Date.now() > end) throw new Error(`no box to tick on data-screen="${step.screen}": neither ${step.sels.join(" nor ")} is visible after ${SCREEN_ACTION_MS / 1000} s`);
    await sleep(SCREEN_POLL_MS);
  }
}

/** Runs one screen's steps with Playwright. Throws when a needed control is missing. */
export async function runScreenSteps(page, steps) {
  for (const step of steps) {
    if (step.unless && (await shown(page, step.unless))) continue;
    if (step.when && !(await shown(page, step.when))) continue;
    if (step.op === "fail") throw new Error(step.why);
    if (step.op === "expectText") {
      await page.getByText(step.text, { exact: false }).first().waitFor({ state: "visible", timeout: SCREEN_ACTION_MS });
      continue;
    }
    if (step.op === "expectAbsent") {
      if (await shown(page, step.sel)) throw new Error(`${step.sel} is shown, want none`);
      continue;
    }
    if (step.op === "expectAbsentText") {
      const loc = page.getByText(step.text, { exact: false }).first();
      if (await loc.isVisible().catch(() => false)) throw new Error(`"${step.text}" is shown, want none`);
      continue;
    }
    if (step.op === "checkAny") {
      await checkAny(page, step);
      continue;
    }
    const loc = target(page, step);
    if (step.ifPresent && !(await loc.isVisible().catch(() => false))) continue;
    const opts = { timeout: SCREEN_ACTION_MS };
    switch (step.op) {
      case "fill":
        if (step.keep && (await loc.inputValue(opts)).trim() !== "") break;
        await loc.fill(step.text, opts);
        break;
      case "click":
        await loc.click(opts);
        break;
      case "check":
        await loc.check(opts);
        break;
      case "uncheck":
        await loc.uncheck(opts);
        break;
      case "checkAll": {
        const all = page.locator(step.sel);
        for (let i = 0; i < (await all.count()); i += 1) {
          const box = all.nth(i);
          if ((await box.isVisible().catch(() => false)) && !(await box.isChecked())) await box.check(opts);
        }
        break;
      }
      case "existing": {
        // The button reads "I already have an Efterhand passkey" or, once switched,
        // "Make a new passkey instead". Press it only when it is in the other state.
        const switched = /new passkey/i.test((await loc.textContent(opts)) ?? "");
        if (switched !== step.want) await loc.click(opts);
        break;
      }
      case "hold": {
        const ready = await holdTarget(page, loc, step);
        if (ready === "left") return;
        if (ready === "busy") break;
        await loc.hover(opts);
        const box = await loc.boundingBox(opts);
        if (!box || box.width === 0 || box.height === 0) throw new Error(`nothing to hold: ${step.sel} has no box`);
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await sleep(step.ms);
        await page.mouse.up();
        break;
      }
      default:
        throw new Error(`unknown step ${step.op}`);
    }
    if (step.endIfRan) break;
  }
}

/** The page's screen reading. A page that cannot be read has no screen yet. */
export async function readScreen(page) {
  return page.evaluate(SCREEN_READ).catch(() => ({ screen: null, sign: NO_SCREEN }));
}

/** Waits until the sign of `read(page)` differs from `sign`. Returns the new reading. */
export async function waitForScreenChange(page, sign, timeout = SCREEN_CHANGE_MS, read = readScreen) {
  const end = Date.now() + timeout;
  for (;;) {
    const r = await read(page);
    if (r.sign !== sign) return r;
    if (Date.now() > end) {
      if (sign === NO_SCREEN) throw new Error(`no [data-screen] root showed within ${timeout / 1000} s`);
      throw new Error(`data-screen stayed "${sign.split("|")[0]}" for ${timeout / 1000} s after its steps`);
    }
    await sleep(SCREEN_POLL_MS);
  }
}

/**
 * Drives screens one at a time. Before each step it reads the screen:
 *   - a page with no data-screen yet (still loading) is waited for, up to SCREEN_CHANGE_MS;
 *   - a screen in `until` ends the walk before its steps;
 *   - a new screen runs `onScreen(screen)`, then its steps; an end screen then ends the walk.
 * Returns { ended, trail }, where trail lists the new screens seen, in order.
 * `read`, `run` and `wait` default to the Playwright versions; tests pass their own.
 */
export async function walkScreens(page, walk = {}, options = {}) {
  const {
    until = [],
    onScreen = async () => {},
    maxSteps = 24,
    read = readScreen,
    run = runScreenSteps,
    wait = waitForScreenChange,
  } = options;
  const trail = [];
  let reading = await read(page);
  for (let i = 0; i < maxSteps; i += 1) {
    const pick = pickScreenDriver(reading);
    if (pick.kind === "none") {
      reading = await wait(page, reading.sign);
      continue;
    }
    if (pick.kind === "unknown") throw new Error(`no driver for data-screen="${pick.screen}" (after ${trail.join(" > ") || "nothing"})`);
    trail.push(pick.screen);
    if (until.includes(pick.screen)) return { ended: pick.screen, trail };
    await onScreen(pick.screen);
    await run(page, screenSteps(pick.screen, walk));
    if (END_SCREENS.includes(pick.screen)) return { ended: pick.screen, trail };
    reading = await wait(page, reading.sign);
  }
  throw new Error(`the walk did not finish after ${maxSteps} screens: ${trail.join(" > ")}`);
}
