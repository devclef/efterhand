# Implementation Plan: 21 The last walk

## Overview

Spec 21 is the last spec before the Kiroween deadline, Friday 4 December 2026, 2:00 PM Pacific. `requirements.md` says what must hold, and `design.md` gives each defect's root cause and the files that change.

| Task | Part | What | Role | Depends on |
|---|---|---|---|---|
| 1 | A | Wait_Step: readable Backup_Key_Card and one heading (A1, A5) | frontend-dev | none |
| 2 | A | Page titles and each simulated warning once (A2, A7) | frontend-dev | none |
| 3 | A | Layout_Check: CT1 and UQ1 with the card open, WH1 | platform-dev | 1, 2 |
| 4 | A | Top_Bar: controls at the inline end everywhere, Demo_Chip in the bar on `/demo` (A3) | frontend-dev | none |
| 5 | A | Top_Bar on `/l/[id]`: Motion_Control and Demo_Chip in the bar (A3) | frontend-dev | 4 |
| 6 | A | Layout_Check: TB1 | platform-dev | 4, 5 |
| 7 | A | Receipt_Cards: Figure_Lines, `layoutNumberLine`, formula before Source (A6) | frontend-dev | none |
| 8 | A | Layout_Check: RF1 | platform-dev | 7 |
| 9 | A | Landing: the ghost holds the envelope; soil reserve only where soil is drawn (A4) | frontend-dev | none |
| 10 | A | Landing page wiring, footer spacer, LS1, HC1 and FG1 (A4) | platform-dev | 9 |
| 11 | B | Client_Limits on prepare and seal (B1) | crypto-dev | none |
| 12 | B | Openings bounded per client and per letter (B2) | crypto-dev | 11 |
| 13 | B | Journey_Check J11 and J12 (B3) | platform-dev | none |
| 14 | C | Property_Tags on every property test (C2) | platform-dev | none |
| 15 | C | Frontend cleanup: dead reveal modules, owner-check files, copy-test records (C5, C6) | frontend-dev | none |
| 16 | C | Data cleanup: `merge.ts` and the `respond.ts` comment (C6) | data-dev | none |
| 17 | C | README, local run, stale docs and records, stale comments (C3, C4, C5, C6) | platform-dev | 14, 15, 16 |
| 18 | D | The last walk on Production, report | platform-dev | 1 to 17 |

The parts run in the order A, B, C, D, and the dispatcher takes the lowest-numbered ready issue. No task depends on a task of another part, except task 18. The owner can stop after any part, or close any Part A fix together with its row as not planned, and `main` stays shippable (Requirement 1.8).

Each task is one GitHub issue and one pull request for one role, inside that role's paths in `.github/agents.json` (plus `shared`) and under `max_changed_lines` (5,000, test files excluded).

## Scope review (read before the loop starts)

`design.md` "Scope review" lists the parts judged too large or too risky for the time left, with reasons. In short:

- **A8 (one set of opening steps) is left out.** It is an L change pinned by spec 16 Requirement 2.1, about 20 test files, the Live_Walk helpers, three QA tool files and all 24 `seal-page-demo` goldens.
- **Cut first if time runs short:** tasks 9 and 10 together (A4, the landing hero), then tasks 7 and 8 together (A6, the receipts), then task 5 (A3 on `/l/[id]`). Cut a fix and its row together: the dispatcher treats an issue closed as not planned as closed, so a row task whose fix was cut would start and fail. If task 5 alone is cut, edit task 6's issue so TB1 leaves out `/l/<id>`. Nothing outside these pairs depends on them.
- **Watch:** tasks 11 and 12 (the limits). Judges behind one shared address share one Client_Key; the constants are in one file.
- **C1** (312 open sub-items) was done by the owner before task 1.
- **Task 18** can turn up Blockers that need fix tasks before the deadline. Start it as soon as task 17 merges and Production is deployed.

## Decisions (fixed)

- The design's Decisions 1 to 11 hold. In particular: the ghost on home holds the envelope as in `docs/readme-hero@2x.png`; the Wait_Step keeps the h1 "Seal your own letter"; a Limited_Response is `429 {"error":"busy"}` with a fixed `Retry-After`; the Client_Key is the last `X-Forwarded-For` entry.
- Copy is final as written in Requirements 4.1, 4.2 and 9.2. No other user-facing string changes.

## Rules for every task

- **Branch and PR.** The dispatcher creates `agent/<role>/issue-N` and the PR "Closes #N". Do not push to `main` or merge. After a hook failure, make a new commit. Do not amend.
- **Scope.** Change only files that match your role's paths in `.github/agents.json` (or `shared`) and are listed in your task's Scope, plus new `*.test.ts(x)` files next to the code they test. A shared test may be deleted only by the role that owns its path. Check your diff with `git diff --name-only origin/main` before you finish and put the list in a commit message body.
- **Frozen (Requirement 1).** No task adds, removes or renames a route, or changes a route's request schema or success response; only tasks 11 and 12 add the Limited_Response. No task changes a file under `src/lib/seal-format/`, `src/lib/crypto/`, `src/lib/db/`, `drizzle/`, `deploy/helm/`, or `scripts/seal-personas*`, `.env.example`, `package.json` or `package-lock.json`. No task adds a `process.env` name read by non-test code. No task changes `content/personas/personas.json`, a persona letter text or a sealed answer. No task changes a Step_Track step name or order. No task changes a file under `.kiro/`, `.github/`, `tools/agents/`, `tools/dispatcher/`, `tools/hooks/`, `scripts/check.sh` or `docs/kiro-writeup.md`. If a task finds it needs a frozen change, it stops before making it and states the path, the change and the reason in a commit message body.
- **No feature, no grading copy (Requirement 1.4).** No string, comment shown to users, colour or layout may grade, explain, score, diff or highlight the gap between what was remembered and what was sealed. Up and down look the same. Orange marks only the reader.
- **Data integrity.** Every figure shown keeps its value, unit, region, period, source and retrieval date, with the period next to it. Rounding only at display time.
- **Rows (Requirement 2).** A new Layout_Check row is a pure verdict function exported from `tools/qa/layout-rules-17.mjs` plus a browser reader, wired into `tools/qa/layout-check.mjs` as a blocker with no `--require`. Its unit test is `src/lib/layout-check-<row>.test.ts` (or `.property.test.ts`) with the unfixed-`main` reading from `design.md` as a failing fixture and the fixed build's reading as a passing fixture. Each failure message names the element, the measured value and the threshold. No row is loosened, and no entry is added to `tools/qa/layout-gate-baseline.json`; a task may remove entries its fix makes pass.
- **Goldens.** `src/components/live/__golden__/seal-draft/` never changes. A task that changes demo Seal_Page markup re-records only the affected files under `__golden__/seal-page-demo/` with `RECORD_GOLDEN=1`, runs `SealPage.demo-golden.test.tsx` without it and sees it pass, and lists every changed golden with the reason in a commit message body.
- **Tests.** Vitest in Node with no DOM library, `renderToStaticMarkup`, pure tests, source scans. Every `fetch` stubbed, no network, `DATABASE_URL` unset. Property tests use fast-check with `numRuns` of at least 100, one `it` block per property, and the tag `// Feature: 21-last-walk, Property N: <title>` with the title from `design.md`. No `.skip`, `.only` or `.todo` is added. A test may change only where it pinned behaviour this spec replaces; name each changed test by file and title with its reason in a commit message body ("none" if empty).
- **Layout runs.** A task that changes `src/app/**` or `src/components/**` runs the Layout_Check on its groups before finishing: `npm run layout-check -- --baseline main --quiet --only-sizes 1280x800,1440x900,390x844 --stages <groups>`, and lists new blockers (there must be none) in a commit message body.
- **Done check.** On the head commit, `npx vitest run` and `bash scripts/check.sh` both exit 0. The commit body states the final commit SHA and both exit codes.
- If `design.md` and the code on `main` disagree, re-read the code, keep the design's behaviour, and say what you changed and why in a commit message body under "Decisions". If the disagreement touches a frozen path, stop instead.

## Tasks

### Part A: defects on the judge path

- [x] 1. Wait_Step: readable Backup_Key_Card and one heading (A1, A5)
  - Agent: `frontend-dev` · Depends on: none · Estimated size: S, ~150 changed lines plus two goldens
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/components/live/BackupKeyCard.tsx`, `src/components/live/stepper/LiveWaitStep.tsx`, `src/components/live/stepper/LiveStepper.tsx`, `src/components/live/stepper/live-steps.ts`, `src/components/live/SealPage.tsx` (only `stepHeading` and its call), `src/components/live/__golden__/seal-page-demo/wait--sealed-backup.html`, `wait--sealed-passkey.html`, and the tests named below.
  - Out of scope: the Wait_Step's desk panel surface (issue #588), the Keep_Step on `/seal`, the headings of every other step, the print rules, any copy change.
  - Design sections: "A1: the Backup_Key_Card is dark on dark", "A5: two headings on the Wait_Step".
  - Steps:
    1. `BackupKeyCard`'s root `section` gets `paper.paper` (from `@/components/ui/paper.module.css`), `data-surface="paper"` and `data-paper=""`, as `LetterCard.tsx` does.
    2. `LiveWaitStep` passes `showDemoLabel={false}` to `BackupKeyCard`.
    3. `stepperDrawsHeading` returns false for every step, so `LiveStepper` draws no step-name h2. `stepHeading("wait")` returns the h1 `LIVE_COPY.liveHeading` with `data-step-heading` and `tabIndex={-1}`.
    4. Re-record the two Wait goldens.
  - Acceptance:
    - [x] 1.1 The Backup_Key_Card paints its paper and shows no second Demo label on the Wait_Step
      - Source and render tests: the card root carries the paper class and `data-surface="paper"` in passkey, backup-only and Simulated_Mode renders; the Wait_Step markup holds no `[data-demo-label]` inside `[data-live-backup-card]`; the Keep_Step render on `/seal` is unchanged.
      - _Requirements: 3.1, 3.2, 3.4, 3.5_
    - [x] 1.2 The Wait_Step shows one heading, which takes focus
      - `SealPage.test.tsx`: the Wait_Step has exactly one `h1` ("Seal your own letter") with `data-step-heading` and no `h2` before the step content, in demo and Simulated_Mode. `live-steps.test.ts`: `stepperDrawsHeading` is false for every step. `LiveStepper` focus tests still find `[data-step-heading]` on every step.
      - _Requirements: 7.1, 7.2, 7.4_
  - Earlier-spec tests changed or retired: `SealPage.test.tsx` ("holds the page heading, not the step name, on Wait"), `live-steps.test.ts` (`stepperDrawsHeading` true for wait), `LiveStepper.test.tsx` (the `<h2>Wait`). Name any other.
  - Validation: `npx vitest run src/components/live`, the two golden tests, the layout run with `--stages live`, then the done check.

- [x] 2. Page titles and each simulated warning once (A2, A7)
  - Agent: `frontend-dev` · Depends on: none · Estimated size: S, ~120 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/components/ui/copy.ts` (only `pageMeta.seal`), `src/app/seal/page.tsx` (only the metadata line), `src/components/how/copy.ts` (only `HOW_COPY.heading`), `src/components/live/copy.ts` (only `simulatedBackupRequired` and `simulatedNotice`), and the tests named below.
  - Out of scope: every other title, description and copy key; `warningSimulated`, `fallbackWarning` and `simulatedKeyReminder` (byte-equal); `/l/<unknown id>`'s title.
  - Design sections: "A2: page titles", "A7: the simulated warning three times".
  - Steps:
    1. Add `UI_COPY.pageMeta.seal` with title "Seal a letter" and description "Write a letter to your future self, seal it, and open it on the date you choose." Use it in `src/app/seal/page.tsx`.
    2. Set `HOW_COPY.heading` to "How a letter is sealed".
    3. Set `LIVE_COPY.simulatedBackupRequired` and `LIVE_COPY.simulatedNotice` to the text of Requirement 9.2.
  - Acceptance:
    - [x] 2.1 `/seal` and `/how-it-is-sealed` titles
      - `route-metadata.test.tsx` imports the `/seal` page, asserts its title and description, and still fails when two routes share a title. `how-it-is-sealed/page.test.tsx` asserts the new h1. The footer link test is unchanged.
      - _Requirements: 4.1, 4.2, 4.3, 4.4_
    - [x] 2.2 Each simulated fact once on Press the seal
      - A new test renders the Seal_Step with Simulated_Mode on in every seal-form state and counts once each: "The backup key is required with a simulated passkey.", "The passkey is simulated in this tab.", "After you leave or reload this tab", "A lost key means a lost letter." and "Revenant cannot recover it." `seal-copy-tone.test.ts` drops the two keys from its lost-key and "leave or reload" lists, keeps them in the Tone_Check list, and asserts `warningSimulated`, `fallbackWarning` and `simulatedKeyReminder` byte-equal to `main`.
      - _Requirements: 9.1, 9.2, 9.3, 9.4_
  - Earlier-spec tests changed or retired: `seal-copy-tone.test.ts` (spec 20 R12.9 and R16.5 for these two keys), `SealPage.simulated.test.tsx` if it pins either string, `how-it-is-sealed/page.test.tsx` (the h1). Name each.
  - Copy evidence: `node tools/hooks/tone-check.mjs` result for each copy file changed.
  - Validation: `npx vitest run src/components/live src/components/ui src/components/how src/app`, then the done check.

- [x] 3. Layout_Check: CT1 and UQ1 with the Backup_Key_Card open, and WH1
  - Agent: `platform-dev` · Depends on: 1, 2 · Estimated size: M, ~400 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `tools/qa/layout-check.mjs` (`checkWaitRules` and the new WH1 reader), `tools/qa/layout-rules-17.mjs` (WH1 verdict), `src/lib/layout-check-wait-card.test.ts` (new), `src/lib/layout-check-wh1.test.ts` (new).
  - Out of scope: CT1's and UQ1's verdict functions (unchanged), every other row.
  - Design sections: "A1" (Row), "A5" (Row).
  - Steps:
    1. `checkWaitRules` walks two more paths at 1440×900 and 390×844: Simulated_Mode (tick the Simulate_Control, two Seal_Button presses), and the virtual-passkey walk with `[data-backup-card="card"]` and `[data-live-backup-offer]` pressed. CT1 and UQ1 run on the Wait_Step of each, with the card in view.
    2. Add WH1: exactly one visible `h1` on the Wait_Step, no visible `h2` before the step content, and `document.activeElement` is that h1 after arrival. Run it on the three Wait paths at both sizes.
  - Acceptance:
    - [x] 3.1 CT1 and UQ1 read the open card
      - Failing fixtures: card text `rgb(31, 27, 22)` on `rgb(11, 9, 18)` (1.15:1), Demo label 1.96:1, two Demo labels. Passing fixtures: the readings on this branch's build.
      - _Requirements: 2.2, 2.3, 3.3_
    - [x] 3.2 WH1
      - Failing fixture: h2 "Wait" at y 187 and h1 at y 240. Passing fixture: one h1 with focus.
      - _Requirements: 2.2, 7.3_
    - [x] 3.3 The new paths pass on this build
      - Run `npm run layout-check -- --quiet --only-sizes 1440x900,390x844 --stages live` on a local build with the personas sealed and `RP_ID=localhost`; list the CT1, UQ1 and WH1 lines in a commit message body. None is a blocker.
      - _Requirements: 2.3, 2.4_
  - Validation: `npx vitest run src/lib`, `LAYOUT_CHECK=1 bash scripts/check.sh`.

- [x] 4. Top_Bar: controls at the inline end on every page, Demo_Chip in the bar on `/demo` (A3)
  - Agent: `frontend-dev` · Depends on: none · Estimated size: S, ~200 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/components/ceremony/scene/scene.module.css` (only the `.topbar`, `.brand`, `.controls` and `.notice` rules), `src/app/demo/page.tsx`, and the tests named below.
  - Out of scope: `/l/[id]` (task 5), the Step_Track, the Top_Bar's controls and their order inside the Controls_Group, the persona notice text, any copy.
  - Design sections: "A3: the Top_Bar moves between pages" (causes 1, 2 and 4; fix part 1).
  - Steps:
    1. `.controls` keeps `margin-left: auto` at every width. Below 600 px the brand comes first and the Controls_Group last, at the inline end; icon controls stay at least 44×44 px.
    2. `/demo` passes `demo` to its shell and drops its in-page `DemoLabel`.
  - Acceptance:
    - [x] 4.1 CSS and `/demo`
      - `topbar-phone-placement.test.ts` and `topbar-slot-css.test.ts` assert the new order and `margin-left: auto` at every width; `src/app/demo/page.test.tsx` asserts the chip in the bar and one Demo label on the page; the persona notice rules and the bar height tests pass unchanged.
      - _Requirements: 5.1, 5.2, 5.4, 5.6, 5.7_
    - [x] 4.2 Layout run
      - The layout run with `--stages landing,demo,persona,live` reports no new blocker; G3, DL1, B1.2, T0 and PH4 lines are listed in a commit message body with their results.
      - _Requirements: 2.4, 5.6_
  - Earlier-spec tests changed or retired: `topbar-phone-placement.test.ts` (controls first below 600 px), `src/app/demo/page.test.tsx` (no chip on `/demo`). Name any other.
  - Validation: `npx vitest run src/components/ceremony src/app/demo`, then the done check.

- [x] 5. Top_Bar on `/l/[id]`: Motion_Control and Demo_Chip in the bar (A3)
  - Agent: `frontend-dev` · Depends on: 4 · Estimated size: M, ~400 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/app/l/[id]/page.tsx`, `src/components/reveal/OpeningFlow.tsx`, `src/components/ceremony/CeremonyRoot.tsx` (only the controls mode), `src/components/ceremony/scene/SceneShell.tsx`, `src/components/ceremony/scene/TopBar.tsx` (only reading the new chip context), and the tests named below.
  - Out of scope: the embedded flow on `/demo/live`, persona pages, the Step_Track, the unlock, recall and reveal logic, the server routes.
  - Design sections: "A3" (cause 3; fix part 2).
  - Steps:
    1. `/l/[id]` passes `controls="calm"`, so the Motion_Control and Skip render in the Top_Bar. The non-embedded live flow passes `controls="host"` to `CeremonyRoot` (not `topbar`, which would add the persona Step_Track).
    2. Add a Demo_Chip context in `SceneShell` (same pattern as `StageReportContext`). `OpeningFlow` sets it once the letter header says the letter is a live demo letter, and stops drawing its own `DemoLabel`. A real letter never sets it.
  - Acceptance:
    - [x] 5.1 Controls and chip in the bar on `/l/[id]`
      - Render tests: `/l/[id]` markup has the Motion_Control inside `[data-topbar]`; no Calm desk button in the region; exactly one Step_Track, with the names Unlock · Remember · Receipts; a live demo letter's flow sets the chip and renders no `[data-demo-label]` of its own; a real letter's flow sets nothing. `CeremonyRoot` and `OpeningFlow` tests updated for the new mode.
      - _Requirements: 5.1, 5.3, 5.4, 5.6_
    - [x] 5.2 Walk
      - `WALK=1` Live_Walk runs that open `/l/<id>` (`live-walk.test.ts` and `backup-only-walk.test.ts`) pass; list their result lines in a commit message body.
      - _Requirements: 2.4, 5.6_
  - Earlier-spec tests changed or retired: the `CeremonyRoot` and `OpeningFlow` tests that pin `region` mode on `/l/[id]`, `src/app/l/[id]/page.test.tsx`. Name each.
  - Validation: `npx vitest run src/components/reveal src/components/ceremony src/app/l`, the layout run with `--stages letter-page,live`, then the done check.

- [x] 6. Layout_Check: TB1
  - Agent: `platform-dev` · Depends on: 4, 5 · Estimated size: M, ~400 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `tools/qa/layout-check.mjs`, `tools/qa/layout-rules-17.mjs`, `src/lib/layout-check-tb1.property.test.ts` (new).
  - Out of scope: G3 and B1.2 (unchanged; G3 may be removed from the Layout_Gate_Baseline if it now passes).
  - Design sections: "A3" (Row), Property 9.
  - Steps:
    1. Add `tb1Failures(readings)` and its reader. The reader opens each route and state of Requirement 5.1 at each Checked_Size (for `/l/<id>`, a live demo letter sealed by the existing virtual-passkey walk, at unlock and at Remember) and reads the boxes of `[data-topbar]`, the Wordmark, the Demo_Chip, the Controls_Group, the Motion_Control and any Demo label outside the bar.
  - Acceptance:
    - [x] 6.1 TB1 verdict and reader
      - _Requirements: 2.2, 5.5_
    - [x] 6.2 Write property test for TB1
      - File: `src/lib/layout-check-tb1.property.test.ts`, with the unfixed readings of `design.md` A3 as a failing fixture.
      - **Property 9: TB1 fails exactly on a moved Top_Bar**
      - **Validates: Requirements 5.2, 5.3, 5.4, 5.5**
    - [x] 6.3 TB1 passes on this build
      - Run the Layout_Check on a local build at the four Checked_Sizes and list the TB1 lines. None is a blocker.
      - _Requirements: 2.3, 5.5_
  - Validation: `npx vitest run src/lib`, `LAYOUT_CHECK=1 bash scripts/check.sh`.

- [x] 7. Receipt_Cards: Figure_Lines, `layoutNumberLine`, the formula before Source (A6)
  - Agent: `frontend-dev` · Depends on: none · Estimated size: M, ~700 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/components/reveal/ReceiptCard.tsx`, `src/components/reveal/reveal.module.css` (only the Figure_Line and badge rules), `src/components/ceremony/figures/line-layout.ts` (new), `line-labels.ts`, `NumberLine.tsx`, `figures.module.css`, `src/components/ceremony/constants.ts` (only `LINE_LABEL_GAP_PX`; `constants.test.ts` and `constants-css.test.ts` if they read it), and the tests named below.
  - Out of scope: the change calculation in `src/lib/figures/`, the change line's wording, the Source disclosure's contents, the recall scale on the Remember step, any copy.
  - Design sections: "A6: Receipt_Cards", Properties 1 to 5.
  - Steps:
    1. Add `layoutNumberLine` as in the design. `LINE_LABEL_GAP_PX` becomes 12. Labels are placed in the order Then, At opening, reader, each centred on its tick and clamped inside the line, on the shallowest row where it fits. Ticks that reach a deeper row are drawn behind the labels above.
    2. `NumberLine` observes its own root with a `ResizeObserver` (window `resize` as the fallback), lays out with `layoutNumberLine` on each change, and sets its height from the rows used.
    3. `ReceiptCard`: the meta line is a block at every width, `period · region` sits in one nowrap span, the Provenance_Badge is its own line with no separator before it, and the formula renders after the change line and before `SourceControl`.
  - Acceptance:
    - [x] 7.1 `layoutNumberLine` and `NumberLine`
      - _Requirements: 8.2, 8.3, 8.4, 8.5_
    - [x] 7.2 Write property tests for the Number_Line layout
      - File: `src/components/ceremony/figures/line-layout.property.test.ts`, five `it` blocks, line widths from 240 to 760 px including 312, 342, 700 and 492.
      - **Property 1: Scale_Labels never crowd each other**
      - **Property 2: Every Scale_Label sits over its own tick, inside the line**
      - **Property 3: The reader's label never pushes Then or At opening down**
      - **Property 4: The Number_Line reserves no empty row**
      - **Property 5: Up and down are laid out alike**
      - **Validates: Requirements 8.2, 8.3, 8.4, 8.5, 8.8**
    - [x] 7.3 Figure_Lines and the formula
      - Render tests: for every persona figure and a live figure, the Figure_Line markup has no separator immediately before the Provenance_Badge, the period and region share one nowrap span, the formula line precedes the Source `details`, and every provenance field of Requirement 8.8 is present. `ReceiptCard.formula.test.tsx` asserts the new order and still one check link per card.
      - _Requirements: 8.1, 8.6, 8.8_
    - [x] 7.4 Layout run
      - The layout run with `--stages persona,live` reports no new blocker; list the L1, TK1, R6.1 and PH lines.
      - _Requirements: 2.4_
  - Earlier-spec tests changed or retired: `ReceiptCard.formula.test.tsx` (formula after Source), `line-labels.property.test.ts`, `line-labels.test.ts` and `tick-leader.test.ts` (6 px gap, row plan order, rule 3), `ReceiptCard.order.property.test.tsx` if it pins the formula and Source order. Name any other.
  - Validation: `npx vitest run src/components/reveal src/components/ceremony`, then the done check.

- [x] 8. Layout_Check: RF1
  - Agent: `platform-dev` · Depends on: 7 · Estimated size: M, ~350 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `tools/qa/layout-check.mjs`, `tools/qa/layout-rules-17.mjs`, `src/lib/layout-check-rf1.test.ts` (new), `src/lib/*.test.ts` that pin L1, TK1 or R6.1's 6 px gap.
  - Out of scope: every other row.
  - Design sections: "A6" (Row).
  - Steps:
    1. Add `rf1Failures` and its reader on the persona receipts (Maya and Tomás) and the live receipts at 1440×900 and 390×844.
    2. L1, TK1 and R6.1 use the 12 px gap.
  - Acceptance:
    - [x] 8.1 RF1 verdict, reader and the 12 px gap in L1, TK1 and R6.1
      - Failing fixture: the 1440×900 readings of `design.md` A6 (labels from a 280 px width on a 492 px line, a 7.1 px gap, the formula at y 917 after Source at y 888, 84.7 px below the lowest label). Passing fixture: this build's readings.
      - _Requirements: 2.2, 8.7_
    - [x] 8.2 RF1 passes on this build
      - _Requirements: 2.3, 8.7_
  - Validation: `npx vitest run src/lib`, `LAYOUT_CHECK=1 bash scripts/check.sh`.

- [x] 9. Landing: the ghost holds the envelope; the soil reserve only where soil is drawn (A4)
  - Agent: `frontend-dev` · Depends on: none · Estimated size: M, ~600 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/components/landing/LandingGhost.tsx` (new), `LandingHero.tsx`, `HeroEnvelope.tsx`, `landing.module.css`, `src/components/ceremony/scene/scene.module.css` (only the `.main` soil reserve), `src/components/ceremony/scene/SceneShell.tsx` (only a `data-soil-bottom` attribute, if used), `src/components/landing/imports.test.ts` (only the temporary `LandingGhost` exemption in step 1a), and the tests named below.
  - Out of scope: `src/app/page.tsx` and `src/app/globals.css` (task 10), the landing copy, the button set and order, the phone layout below 900 px, `/demo`.
  - Design sections: "A4: the landing hero and the band above the footer", fix part 1.
  - Steps:
    1. `LandingGhost` renders the ghost holding `HeroEnvelope` in the held slot of the shared drawing `Ghost` (`src/components/ceremony/scene/Ghost.tsx`: its `children` render in `.heldSlot`, the same slot `PersonaGhost` passes its Envelope through), with `gradientId="ghost-body-landing"`, marked `data-landing-ghost-holds`, so exactly one `[data-landing-seal]` is visible at every width. `LandingGhost` is a server component: no `"use client"`, no `PersonaGhost`, no `eyes.ts`, no ceremony providers (R9.15 keeps `src/app/page.tsx`'s import graph clear of `PersonaGhost.tsx` and `eyes.ts`).
    1a. Do not render `LandingGhost` from `LandingHero` or any other component. Only `src/app/page.tsx` renders it, in place of the backdrop's bare `Ghost`, and that is task 10. Until task 10, `/` renders exactly as on `main` (the column envelope stays visible, because the hide rule needs `[data-landing-ghost-holds]` on the page), and `src/test/landing*.test.tsx` and `src/app/page.test.tsx` pass unchanged. Test `LandingGhost` on its own in `src/components/landing/LandingGhost.test.tsx`. `src/components/landing/imports.test.ts` requires every landing file to be reached from a route, which task 9 must not do: add one temporary exemption for `LandingGhost.tsx`, with the reason `task 10 wires it into src/app/page.tsx`, and keep every other landing file covered. Task 10 removes the exemption.
    2. At 900 px and wider, hide the column's `[data-block="seal"]` when `body:has([data-landing-ghost-holds])`. Lay out the hero in two columns, the ghost in the light on a soil strip under it, so the ghost, envelope, h1 and primary button fit the First_Viewport at 1280×800 and 1440×900. Keep "Memory drifts with time." on one line at 1440 px (R5.4), with the text column wide enough that the line ends inside its box and clear of the ghost.
    3. `.main` reserves `--soil-clear` only when the scene draws its soil strip at the page bottom.
  - Acceptance:
    - [x] 9.1 `LandingGhost` and the hero layout
      - Render and source tests: `LandingGhost` holds the envelope; exactly one visible `[data-landing-seal]` at 900 px and wider with `LandingGhost`, and the column copy shown when `LandingGhost` is absent; the column envelope rule is scoped to 900 px and wider and to `[data-landing-ghost-holds]`; the phone order below 900 px is unchanged; the headline rules keep R5.4's one-line first sentence at 1440 px. `imports.test.ts` passes with only the temporary `LandingGhost.tsx` exemption, and still fails for any other unimported landing file.
      - _Requirements: 6.1, 6.2, 6.3, 6.7_
    - [x] 9.2 The soil reserve
      - Source tests: `.main`'s `--soil-clear` padding applies only with a bottom soil strip; `soil-band-position.test.ts` and `flow-fit.test.ts` pass, or change only where they pinned the unconditional reserve.
      - _Requirements: 6.5_
    - [x] 9.3 Layout run
      - The layout run with `--stages landing,demo,persona,live` reports no new blocker; list LG1, LS1, BTN, CTA1, F2, NB1 and R5.4.
      - _Requirements: 2.4_
  - Earlier-spec tests changed or retired: `src/components/landing/imports.test.ts` (the temporary `LandingGhost.tsx` exemption only); landing tests that pin the column envelope at 900 px and wider or the nowrap headline; scene tests that pin the unconditional soil reserve. Name each.
  - Copy evidence: none (no string changes).
  - Validation: `npx vitest run src/components/landing src/components/ceremony`, then the done check.

- [x] 10. Landing page wiring, footer spacer, LS1, HC1 and FG1 (A4)
  - Agent: `platform-dev` · Depends on: 9 · Estimated size: M, ~450 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/app/page.tsx`, `src/app/globals.css` (only `.site-footer::before` and the #199 rule), `src/lib/landing-backdrop.ts` (only if needed), `tools/qa/layout-check.mjs`, `tools/qa/layout-rules-17.mjs`, `tools/qa/layout-gate-baseline.json` (remove passing entries only), `src/lib/layout-check-fg1-hc1.property.test.ts` (new), `src/test/landing*.test.tsx`, `src/test/footer-layout.test.tsx`, `src/app/page.test.tsx`, `src/lib/layout-check-u8-ls1-p1.test.ts`, `src/components/landing/imports.test.ts` (only removing task 9's temporary exemption).
  - Out of scope: the landing components (task 9), every other page's markup.
  - Design sections: "A4", fix part 2, Property 10.
  - Steps:
    1. `page.tsx` passes `<LandingGhost/>` as the backdrop's child in place of the bare `Ghost`; the `<noscript>` rule still settles the ghost. Remove the temporary `LandingGhost.tsx` exemption from `src/components/landing/imports.test.ts`, so the guard again proves every landing file is reached from a route.
    2. The footer spacer becomes 2 rem; the #199 case (persona and live flows at 360×640) keeps the footer below all content.
    3. Make LS1 a blocker at 1280×800 and 1440×900, and make its reader (and HC1's) pick the visible `[data-landing-seal]`, not the first in the document. Add HC1 and FG1 (FG1 on every route at 1440×900, 1280×800 and 390×844, and the #199 no-overlap check at 360×640).
  - Acceptance:
    - [x] 10.1 Page wiring and the footer spacer
      - `page.test.tsx` and `src/test/landing*.test.tsx`: one ghost pit, the `LandingGhost` and column seals marked so CSS shows one, `data-landing-ghost-holds` present, the noscript rule present. `footer-layout.test.tsx` pins the 2 rem spacer.
      - R9.15 in `src/test/landing.test.tsx` and `src/test/landing-ghost.test.tsx`: "holds no Envelope" changes to the pit holding the `HeroEnvelope` (and still not the Accent link); the one-pit test and the import-graph test (no `eyes.ts`, no `PersonaGhost.tsx` reached from `src/app/page.tsx`) stay as they are.
      - _Requirements: 6.1, 6.4, 6.5_
    - [x] 10.2 LS1, HC1 and FG1
      - Failing fixtures: the 1440×900 boxes of `design.md` A4 (seal 740..907, ghost 812..1262 × 115..655 holding nothing, headline to x 860, Footer_Gap 238 px). Passing fixtures: this build's readings. LG1 unchanged.
      - _Requirements: 2.2, 6.6_
    - [x] 10.3 Write property test for FG1 and HC1
      - File: `src/lib/layout-check-fg1-hc1.property.test.ts`.
      - **Property 10: FG1 and HC1 follow their thresholds**
      - **Validates: Requirements 6.2, 6.5, 6.6**
    - [x] 10.4 The rows pass on this build, with JavaScript on and off
      - Run the Layout_Check with `--stages landing,demo,persona,live,letter-page` at the four Checked_Sizes and list LS1, HC1, FG1, LG1, R5.4 and H1.6; take one JavaScript-off screenshot of `/` at 1440×900 and describe it in a commit message body.
      - _Requirements: 2.3, 6.2, 6.4, 6.6_
  - Validation: `npx vitest run src/lib src/test src/app`, `LAYOUT_CHECK=1 bash scripts/check.sh`.

### Part B: availability through judging

- [x] 11. Client_Limits on prepare and seal (B1)
  - Agent: `crypto-dev` · Depends on: none · Estimated size: M, ~350 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/lib/letter-store/rate-limit.ts` (new), `src/lib/letter-store/http.ts` (only an optional headers argument on `json()`), `src/app/api/letters/demo/prepare/route.ts`, `src/app/api/letters/demo/seal/route.ts`, `src/app/api/letters/prepare/route.ts`, `src/app/api/letters/seal/route.ts`, and the tests named below.
  - Out of scope: `DRAFT_CAP`, `LIVE_SEAL_CAP` and their queries (unchanged), the openings route (task 12), the browser, the database, the Helm chart, any environment variable, `src/middleware.ts`.
  - Design sections: "Part B: limits and the Journey_Check" (Facts, The limiter), Properties 6 and 7.
  - Steps:
    1. Write `rate-limit.ts` as in the design, with a server-only guard like `clock.ts`, the buckets `prepare`, `demoSeal` and `realSeal`, `LIMITED_RESPONSE`, `clientKey` and `resetLimiterForTests`.
    2. Each route reads `clientKey(request.headers)`, checks `allows` first, answers the Limited_Response when it is false, and calls `record` only on its success response.
  - Acceptance:
    - [x] 11.1 The limiter and the four routes
      - Route tests (with `X-Forwarded-For` set): the 21st prepare from one key in 10 minutes gets the Limited_Response with `Retry-After` and writes no draft; a request with no forwarding header is never limited; a different key still prepares; a rejected request (400, 409, 429 from a cap) does not count; the global caps still answer as before. Existing route tests call `resetLimiterForTests()` and pass unchanged. `no-console.test.ts` covers `rate-limit.ts` and the four routes.
      - _Requirements: 10.1, 10.2, 10.3, 10.4, 10.6, 10.7_
    - [x] 11.2 Write property tests for the limiter and the key
      - File: `src/lib/letter-store/rate-limit.property.test.ts`, two `it` blocks.
      - **Property 6: The limiter never admits more than its windows allow**
      - **Property 7: The Client_Key is the address the nearest proxy wrote**
      - **Validates: Requirements 10.1, 10.2, 10.3, 10.5, 11.3**
  - Earlier-spec tests changed or retired: none expected; route tests gain only the reset. Name any other.
  - Validation: `npx vitest run src/lib/letter-store src/app/api/letters`, `LAYOUT_CHECK=1 bash scripts/check.sh` and `npm run live-walk` against a local build, with the count of 429 responses seen (0 expected) in a commit message body; then the done check.

- [x] 12. Openings bounded per client and per letter (B2)
  - Agent: `crypto-dev` · Depends on: 11 · Estimated size: S, ~250 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `src/app/api/openings/route.ts`, `src/lib/letter-store/rate-limit.ts` (the openings buckets), `src/lib/letter-store/queries.ts` (only `findLetter` returning the letter kind), and the tests named below.
  - Out of scope: the `openings` table and its triggers, the request schema, the 413, 400, 404 and 403 responses, the browser.
  - Design sections: "Openings", Property 8.
  - Steps:
    1. Check `openingsClient` before reading the body. After the ciphertext is decoded and the letter is found and openable, check the byte buckets for the client and the letter (persona or other) and `openingsLetter` for live and real letters. Answer the Limited_Response when any is reached.
    2. After a successful insert, `record` every checked bucket, with the ciphertext byte count for byte buckets.
  - Acceptance:
    - [x] 12.1 The route and its limits
      - Route tests: 31 posts in 10 minutes from one key, the 11th record in an hour for one live letter, and a persona letter over 8 MiB in 24 hours each get the Limited_Response and insert nothing; a 404, 403 or 413 does not count; `route.test.ts` and `leak.test.ts` pass with the reset added.
      - _Requirements: 11.1, 11.2, 11.3, 11.4, 11.5_
    - [x] 12.2 Write property test for the openings budgets
      - File: `src/lib/letter-store/openings-limit.property.test.ts`.
      - **Property 8: Opening records stay inside their budgets**
      - **Validates: Requirements 11.1, 11.2, 11.3**
  - Earlier-spec tests changed or retired: none expected. Name any other.
  - Validation: `npx vitest run src/lib/letter-store src/app/api/openings`, then the done check.

- [x] 13. Journey_Check J11 and J12 (B3)
  - Agent: `platform-dev` · Depends on: none · Estimated size: M, ~400 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `tools/qa/journey-check.mjs`, `src/lib/qa-journey-check*.test.ts`, `src/test/journey-check.test.ts`.
  - Out of scope: `.github/workflows/journey-check.yml` (the owner already schedules J11 when the script has it), the existing checks J1 to J10 and Q1.2, the Live_Walk files.
  - Design sections: "J11 and J12".
  - Steps:
    1. Add J11 to `ALL_CHECKS` (the default list). Add J12 to a new `ON_DEMAND_CHECKS` list that `--require` accepts but the default does not include.
    2. Implement both walks as in the design, copying the selectors from the Live_Walk with a comment naming their source.
  - Acceptance:
    - [x] 13.1 J11 and J12
      - Pure tests: argument parsing (J12 only with `--require`), the result line format, and a scan that no output, screenshot name or issue text built by J11 or J12 contains the key variable.
      - _Requirements: 12.1, 12.2, 12.3, 12.5_
    - [x] 13.2 Run against a local build and Production
      - Run `node tools/qa/journey-check.mjs --url http://localhost:<port> --no-issue --require J11,J12` against a local build with `RP_ID=localhost`, then `--url https://revenant.devclef.se --no-issue --require J11` once. List both result lines and the request count per run in a commit message body.
      - _Requirements: 12.1, 12.4_
  - Validation: `npx vitest run src/lib`, then the done check.

### Part C: evidence and paperwork

- [x] 14. Property_Tags on every property test (C2)
  - Agent: `platform-dev` · Depends on: none · Estimated size: M, ~300 changed lines (comments)
  - Follow 'Rules for every task' in tasks.md.
  - Scope: comment lines in every untagged `src/**/*.test.ts(x)` that uses `fc.assert` or is named `*.property.test.*` (shared), the rename of `src/components/ceremony/timings.property.test.ts` to `timings.test.ts`, `src/lib/property-tags.test.ts` (new).
  - Out of scope: any test body, assertion or `numRuns`; non-test files.
  - Design sections: "Part C", "Agent tasks", C2.
  - Steps:
    1. For each untagged file, find the spec and property it implements from the pull request that added it (`git log --follow --diff-filter=A`), that PR's issue marker, and the spec's `design.md` "Correctness Properties". Add one Property_Tag per property it checks, with the exact title. Fix headers that name the wrong spec (`same-figure.property.test.ts` is spec 12 Property 3).
    2. Rename `timings.property.test.ts` to `timings.test.ts`.
    3. `property-tags.test.ts` parses every `.kiro/specs/*/design.md` property heading (both the `### Property N: <title>` form and spec 17's `Property N: Bug Condition - <title>` form) and fails for a `*.property.test.*` file with no valid tag and not on its exemption list, and for a tag whose spec or title does not exist. The exemption list names each file with its reason; keep it as short as the evidence allows.
  - Acceptance:
    - [x] 14.1 Tags added and the rename
      - The commit body lists each file with the tag added, and states before and after counts with their commands (`git ls-files 'src/**/*.property.test.*' | wc -l`, and the tag grep from `design.md`).
      - _Requirements: 14.1, 14.2, 14.3, 14.5_
    - [x] 14.2 The tag scan
      - _Requirements: 14.4_
  - Validation: `npx vitest run`, then the done check.

- [x] 15. Frontend cleanup: dead reveal modules, owner-check files, copy-test records (C5, C6)
  - Agent: `frontend-dev` · Depends on: none · Estimated size: M, ~1,200 removed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: remove `src/components/reveal/Fingerprint.tsx`, `AuthorTestimony.tsx`, `RememberedAnswers.tsx`, `StagePanel.tsx` with their own tests; the `reveal.module.css` rules only they use; `src/components/live/owner-check.md`, `owner-check-pr.md`, `owner-check-shots/`; rewrite `content/personas/letters/eu-copy-test.md`, `us-copy-test.md`, `us-priya-copy-test.md`; update the tests named below.
  - Out of scope: persona letter text, sealed answers, `personas.json`, every live module.
  - Design sections: "Agent tasks", C5 and C6 frontend half; Decision 9.
  - Steps:
    1. Prove each module has no non-test importer (`git grep`), then remove it with its own test and its only-used CSS classes. Update `retired-tokens.test.ts`, `answer-display-scan.test.ts`, `live-reveal-contrast.test.ts`, `kept-sample-reveal.test.tsx`, `recall-answer-echo.test.tsx` and `sample-label.property.test.tsx` so they still check what remains.
    2. Remove the owner-check files.
    3. Apply the `neutrality.md` copy test to each persona's current letter, questions, sealed answers and recollections. Record each row's result, "Applied by frontend-dev on <date>", no real person's name, and nothing about the opening event or date spec 18 replaced.
  - Acceptance:
    - [x] 15.1 Dead modules removed
      - `npm run build` succeeds; the commit body lists every removed file and class and the grep that shows no importer.
      - _Requirements: 18.1, 18.3_
    - [x] 15.2 Owner-check files removed and copy-test records current
      - `retired-phrases.test.ts` and `persona-dates-guard.test.ts` pass; a grep for "Result: pending" and for the removed name in `content/` returns nothing.
      - _Requirements: 17.2, 17.3_
  - Earlier-spec tests changed or retired: the tests named in step 1 and the four removed modules' own tests. Name each.
  - Validation: `npx vitest run src/components`, then the done check.

- [x] 16. Data cleanup: `merge.ts` and the `respond.ts` comment (C6)
  - Agent: `data-dev` · Depends on: none · Estimated size: S, ~150 removed lines
  - Follow 'Rules for every task' in tasks.md.
  - Scope: remove `src/lib/figures/merge.ts`, `merge.test.ts`, `merge.property.test.ts`; the comment at `src/app/api/figures/respond.ts:62`.
  - Out of scope: every other figures module and behaviour.
  - Design sections: "Agent tasks", C6 data half.
  - Steps:
    1. Prove `mergeLoadedFigures` has no non-test importer, then remove the three files.
    2. Rewrite the `respond.ts` comment to say a failed read answers 200 with the bundled fallback and `no-store`, and 500 only when no series has a bundled figure.
  - Acceptance:
    - [x] 16.1 `merge.ts` removed and the comment true
      - _Requirements: 18.1, 18.2, 18.3_
  - Validation: `npx vitest run src/lib/figures src/app/api/figures`, then the done check.

- [x] 17. README, local run, stale docs and records, stale comments (C3, C4, C5, C6)
  - Agent: `platform-dev` · Depends on: 14, 15, 16 · Estimated size: M, ~1,500 changed lines (mostly removals)
  - Follow 'Rules for every task' in tasks.md.
  - Scope: `README.md`, remove `docs/writeup-gaps.md` and `docs/video-script.md`, `src/lib/docs-wording.test.ts`, `src/lib/persona-docs.test.ts`, `src/components/reveal/no-fold-scan.test.ts` (shared, edit only), `src/test/persona-dates-guard.test.ts`, `tools/qa/part-d-walk-record.txt`, `tools/qa/patches/spec-12-tasks.evidence.md`, `vitest.config.ts` (comment only), `.gitignore` (comment and dead lines only).
  - Out of scope: `docs/kiro-writeup.md` (owner), the README's product description and links other than the sections named here.
  - Design sections: "Agent tasks", C3 README, C4, C5 and C6 platform half.
  - Steps:
    1. Rewrite the README local run as Requirement 16.1, then run it on a fresh clone in a temporary folder with a throwaway Postgres container (name containing "test", removed afterwards) and record that `/demo/personas/us-maya` reaches its first question and `/demo/live` reaches Press the seal.
    2. Recount the README "Built with Kiro" numbers and "Who wrote what" that come from the repository (git, file counts) at this branch's base commit, each with its command, and state the commit. Leave numbers that need the GitHub API or the Crew hook log (merged pull requests, blocked issues, hook blocks) as they are, marked with the date they were counted; the owner recounts them. Remove any claim Requirement 15.3 forbids.
    3. Remove the two docs and drop them from the four tests.
    4. Replace every `/home/...` path in the two `tools/qa` records with `<workspace>/...`, changing nothing else.
    5. Fix the `vitest.config.ts` and `.gitignore` comments.
  - Acceptance:
    - [x] 17.1 The local run works on a clean clone
      - _Requirements: 16.1, 16.2_
    - [x] 17.2 README numbers and claims
      - _Requirements: 15.2, 15.3_
    - [x] 17.3 Stale docs, records and comments
      - `grep -rn '/home/' tools/qa/part-d-walk-record.txt tools/qa/patches/spec-12-tasks.evidence.md` returns nothing.
      - _Requirements: 17.1, 17.4, 18.2_
  - Earlier-spec tests changed or retired: the four tests that read `docs/video-script.md`. Name each.
  - Validation: `npx vitest run src/lib src/test src/components/reveal`, then the done check.

### Part D: the last walk

- [x] 18. The last walk on Production, report
  - Agent: `platform-dev` · Depends on: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17 · Estimated size: M, ~500 changed lines
  - Follow 'Rules for every task' in tasks.md.
  - Before this task: the owner has deployed merged `main` to Production and set this issue to `status:ready` (it is held at `status:blocked` until then).
  - Scope: `tools/qa/journey-check.mjs` (J13 and J14 in `ON_DEMAND_CHECKS`, `--reduced-motion`, `--no-js-shot`), `src/lib/qa-journey-check*.test.ts`, `src/test/journey-check.test.ts`, `tools/qa/last-walk-record.md` (new), `README.md` (the result line and the recount only).
  - Out of scope: any product fix (Blockers become owner-added fix tasks), the scheduled workflow, `docs/kiro-writeup.md`.
  - Design sections: "Part D: the last walk".
  - Steps:
    1. Add J13 (`/seal` through the Keep_Step, backup key only), J14 (the README walk-through exactly as written on `us-maya`, `eu-tomas` and `us-priya` at 1440×900 and 390×844, a screenshot per step), `--reduced-motion` and `--no-js-shot`. None is in the default list.
    2. Record the commit SHA and image Production runs (`GET /api/health`).
    3. All of the walk's Production requests come from one address, so pace the runs to stay inside the Client_Limits of Requirements 10 and 11 (at most 10 demo seals per 10 minutes, 50 per 24 hours, 30 openings per 10 minutes): count seals per section and wait for the window where needed. A Limited_Response caused by the walk's own pace is re-run after the window, not a Blocker; the report lists each one. Run, against `https://revenant.devclef.se`: the Layout_Check at 1440×900 and 390×844; the Journey_Check with `--no-issue --reveal` and every check J1 to J14 and Q1.2; J11, J12 and J14 again with `--reduced-motion`; `--no-js-shot`. Open each J11 and J12 letter again from its link with the backup key.
    4. Write `tools/qa/last-walk-record.md`: every step, route, size, motion setting, result and screenshot name, the real letter id J13 sealed, and the Blocker count. Screenshots stay outside the repository. Record no key, letter text or answer.
    5. Update the README result line and recount its repository numbers at this branch's base commit, as in task 17.
  - Acceptance:
    - [x] 18.1 J13, J14 and the two options
      - _Requirements: 20.2, 20.4, 20.5, 20.9_
    - [x] 18.2 The walk and its report
      - _Requirements: 20.1, 20.2, 20.3, 20.4, 20.5, 20.6, 20.8, 20.9_
    - [x] 18.3 Zero Blockers, or the list of Blockers for the owner
      - _Requirements: 20.7_
  - Validation: `npx vitest run src/lib`, then the done check.

## Owner steps

These change owner-only paths or happen outside the repository. They have no checkbox, so they open no issue.

### Done before task 1, in the commit that adds this spec

- **C1 checkbox audit.** Specs 12 to 20: 278 sub-items ticked, 34 left open with "**Not done:**" and the reason. 16 task 16 stays open with the reason (issue #524 belongs to spec 15 task 15). 15 task 16 and 16 task 17 carry "Not done" (issue #525, not planned). `08-judge-polish/later-tasks.md`: task 23 and 23.1 ticked as done in spec 10 task 15; task 24 carries "Not done" with what replaces it (Requirement 13.1, 13.2).
- **spec-sync.** `tools/dispatcher/spec_sync.py` ticks the sub-items of a completed task, except "**Not done:**" lines, with tests in `tools/dispatcher/tests/test_spec_sync.py` (Requirement 13.3).
- **C7 hook format.** `timeout` moved from `action` to the hook in `agents-check-on-save.json` and `crypto-tests-on-save.json` (Requirement 19.1).
- **J11 on the schedule.** `.github/workflows/journey-check.yml` adds J11 to `--require` when `tools/qa/journey-check.mjs` defines it, so the schedule picks it up when task 13 merges (Requirement 12.6).
- **Steering.** `tone.md` and `structure.md`: the ghost on home holds the sealed envelope at 900 px and wider. `tech.md`, `product.md` and `crypto.md`: per-client in-memory limits on the letter and openings routes are in the MVP.
- **Write-up, static corrections.** `docs/kiro-writeup.md`: spec 17 is a bugfix spec; spec 21 is described; the model line, the property-tag claim and the "one issue and one PR" claim are corrected.

### After task 13 merges

- Confirm the next scheduled Journey_Check run prints a J11 line.

### Before task 18

- Deploy merged `main` to Production from the Fleet repository and confirm `/api/health`. Then set task 18's issue from `status:blocked` to `status:ready`.

### After task 18

- If the report lists a Blocker: add a fix task numbered 19 or later to this file for each, with its role and the Blocker's row, and a new last-walk task after them. Repeat until a walk reports zero Blockers (Requirement 20.7).
- Recount every number in `docs/kiro-writeup.md` and the README's GitHub and hook-log numbers at the final `main` commit with its command, replace the spec 20 result with the Last_Walk result as the result of spec 21, record one run of each IDE hook, and check the README numbers match (Requirements 15.1, 15.2, 19.2).

## Notes

- Tasks 3, 6, 8 and 10 are platform-dev rows that land after their fix, because frontend-dev cannot edit `tools/qa/**` and a row that fails on `main` would break the layout gate.
- Tasks 1 and 5 touch different parts of the live and reveal code; only task 1 changes goldens (the two Wait files).
- Task 13's Production run seals one live demo letter. Task 18 seals live demo letters, one real letter on `/seal` (J13), and stores one Opening_Record per persona walk.
- Every PR is reviewed by the dispatcher's QA run, so no task asks for a review.

## Task Dependency Graph

```json
{
  "waves": [
    { "id": 0, "tasks": ["1.1", "2.1", "4.1", "7.1", "9.1", "11.1", "13.1", "14.1", "15.1", "16.1"] },
    { "id": 1, "tasks": ["1.2", "2.2", "4.2", "7.2", "9.2", "11.2", "13.2", "14.2", "15.2"] },
    { "id": 2, "tasks": ["3.1", "5.1", "7.3", "9.3", "12.1"] },
    { "id": 3, "tasks": ["3.2", "5.2", "7.4", "10.1", "12.2"] },
    { "id": 4, "tasks": ["3.3", "6.1", "8.1", "10.2", "17.1"] },
    { "id": 5, "tasks": ["6.2", "8.2", "10.3", "17.2"] },
    { "id": 6, "tasks": ["6.3", "10.4", "17.3"] },
    { "id": 7, "tasks": ["18.1"] },
    { "id": 8, "tasks": ["18.2"] },
    { "id": 9, "tasks": ["18.3"] }
  ]
}
```
