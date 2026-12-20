# Design Document

Spec: 21 The last walk

## Overview

Spec 21 repairs seven defects on the judge path (Part A), bounds the three public write routes so one client cannot use them up (Part B), makes the repository's Kiro evidence exact (Part C), and ends with one walk of everything a judge can do on Production (Part D). It adds no feature and changes no route path, sealed format, table, trigger or crypto code (Requirement 1).

Each Part A defect is two tasks, as in spec 17: a fix by the role that owns the files, then a Layout_Check row by platform-dev that fails on the unfixed reading and passes on the fixed build. The row lands after the fix, so the layout gate on `main` stays green (Requirement 2.3).

Facts were taken on 1 and 2 December 2026 from `main` at `91ad1aca` and from Production, with probe scripts kept outside the repository. Production writes made while investigating: at most four live demo letters on `/demo/live` and two persona reveals (one Opening_Record each). Nothing was sealed on `/seal`.

## Decisions

1. **The ghost on home holds the envelope (A4).** The request asks for a hero "consistent with `docs/readme-hero@2x.png`". That image shows the ghost at the inline end, in the purple light, on the soil, holding the sealed envelope in front of its body, with the headline at the inline start. `tone.md` line 36, `structure.md` line 81 and spec 15 Requirements 5.5 and 6.1 say there is no ghost on home. The owner put the ghost back on home in PR #611 (23 November) and made the README image on 24 November, so the steering is stale. This spec follows the image. The owner updates `tone.md` and `structure.md` in the same commit as this spec.
2. **A8 is left out.** See "A8: left out" below.
3. **The Wait_Step keeps the h1 "Seal your own letter" (A5).** The other steps after Press the seal show that h1. The Step_Track already names the step "Wait". Dropping the stepper's h2 is one change and keeps one h1 per page.
4. **The simulated warning keeps the top sentence (A7).** `warningSimulated` in `[data-warning-text]` holds the two facts a lost letter depends on. The two other strings shrink to the one fact each adds.
5. **Limits live in the app process (B1, B2).** The app runs one replica (`values.yaml` `replicaCount: 1`, one `node server.js` process), so an in-memory limiter is exact except during a rollout, when two pods briefly run. No table, no migration, no environment variable, no chart change. The limits are constants in one file the owner can change.
6. **The Client_Key is the last `X-Forwarded-For` entry.** Production sits behind Traefik (`ingressClassName: traefik`, Service `externalTrafficPolicy: Local`, read with `kubectl` on 2 December). With `Local`, the client address reaches Traefik. Traefik does not trust incoming forwarded headers from unknown sources by default and writes the address it saw. The last entry is the one the nearest proxy wrote, so a client cannot choose it. If neither header is present, the request did not come through the ingress: it is a local run, a test, or a call from inside the cluster. Such a request is not limited, so the layout gate and the Live_Walks, which run many seals against one local server, never hit a limit. Unit tests set `X-Forwarded-For` to exercise the limits.
7. **A Limited_Response is the response the caps already send.** `429 {"error":"busy"}` is what `DRAFT_CAP` and `LIVE_SEAL_CAP` answer today, and the browser already maps any 429 on prepare and seal to the calm busy state, and any non-201 on openings to the calm "could not be recorded" state. So Part B needs no client change and no new copy. `Retry-After` is a fixed value per route, not a computed one.
8. **Owner-only work is done by the owner.** No role may write `.kiro/**`, `.github/**`, `tools/dispatcher/**` or `docs/kiro-writeup.md`. So the C1 checkbox audit, the spec-sync change, the hook format (C7), the steering edits and the J11 schedule are Owner_Steps, done before task 1 in the commit that adds this spec. The write-up recount and the Part D result in the write-up come after task 18.
9. **The copy-test records are brought up to date, not deleted (C5).** `neutrality.md` asks for persona letters to be reviewed against the copy test, and `retired-phrases.test.ts` reads `us-copy-test.md`. Each record is redone by frontend-dev against the current persona text, names who applied it (the role agent, with the date), and names no real person.
10. **`docs/video-script.md` and `docs/writeup-gaps.md` are removed (C5).** The video is recorded and linked from the README. Both files describe plans and gaps from November. Four tests read the video script; they drop it in the same task.
11. **Task 18 waits for the deploy.** spec-sync opens every task's issue at once as `status:ready`; the dispatcher claims task 18 as soon as its dependencies close, but Production must first run the merged `main`. The owner sets task 18's issue to `status:blocked` as soon as spec-sync opens it, and back to `status:ready` after deploying.

## Scope review: parts too large or too risky for the time left

The owner can cut any of these by closing its issues as not planned, a fix together with its row task. No later part depends on them (Requirement 1.8).

| Part | Size and risk | Reason | Recommendation |
|---|---|---|---|
| A8 one set of opening steps | L, high | Spec 16 Requirement 2.1 states the four tracks word for word. About 20 unit test files, 4 Live_Walk files, 3 QA tool files, the Layout_Gate_Baseline and all 24 `seal-page-demo` goldens pin the names. Three stage-to-step mapping functions in three folders would have to agree, and the forward-only reducers hide a wrong mapping until a walk catches it. | Left out of this spec. |
| A4 landing hero (tasks 9, 10) | M, medium | Moves the envelope into the ghost's layer, retires the column envelope at 900 px and wider, changes the footer reserve on every page. Pinned by about 15 tests and rows LG1, LS1, BTN, CTA1, H1.6, FT1. Needs the steering edit of Decision 1. | Keep, last in Part A. Cut first if time runs short. |
| A6 receipts (tasks 7, 8) | M, medium | New pure layout function, a `ResizeObserver`, CSS height, gap and markup changes. Rows L1, TK1, R6.1 and the PH rows read the same boxes. | Keep. Cut second. |
| A3 on `/l/[id]` (task 5) | M, medium | Moves the region-mode Calm control into the Top_Bar and turns the Demo_Chip on from the client after the letter loads. Pinned by `CeremonyRoot`, `OpeningFlow` and Live_Walk tests. | Keep. Cut third. |
| B1, B2 limits (tasks 11, 12) | M, medium | Judges behind one office address share one Client_Key. The limits are set so a group of tens still fits (20 prepares per 10 minutes). A restart resets the counts. | Keep. The owner can raise any constant in one file. |
| C1 checkbox audit | L | 312 open sub-items in specs 12 to 20, each judged against its pull request. | Done by the owner before task 1: 278 ticked, 34 marked "Not done" with a reason. |
| D the last walk (task 18) | M, open-ended | Any Blocker it finds needs a fix task and another walk before the deadline. | Keep. Start it as soon as task 17 merges and the deploy is done. |

## Part A: root causes and fixes

"Confirmed" means measured in Chromium on Production at the stated size. "Likely" means read from the code.

### A1: the Backup_Key_Card is dark on dark

**Cause (confirmed).** `BackupKeyCard.tsx:56` renders `<section className={styles.card}>` with no paper class. `.card` (`live.module.css:736`) sets only font and margin. Its text classes use the paper ink `--ink` (`#1f1b16`): `.cardTitle`, `.cardOpens`, `.cardLink` and the print button `.secondary`. On the Wait_Step the card sits inside `.deskPanel` (`live.module.css:52-65`), which since issue #588 paints no background, so the first opaque surface is the scene, `rgb(11, 9, 18)`. Measured: 1.15:1 for the title, description, link label, link, QR hint and print button, 1.96:1 for the card's Demo label, at 1440×900 and 390×844, in Simulated_Mode and after "Show my backup key card". The key box (`--paper-deep`) and the QR (`#ffffff`) paint their own backgrounds, so they read. `LetterCard.tsx:79-85` carries `paper.paper`, so the Letter_Card reads (14.38:1).

**Keep_Step (likely).** `SealedView real` wraps the card in `.panel`, which paints `--paper`, so it reads on `/seal` today.

**Why the checks missed it (confirmed).** The CT1 reader works: run on the Production simulated Wait_Step it returns nine failures. But `checkWaitRules` (`layout-check.mjs:1972`) chooses `[data-backup-card="skip"]`, so no card renders, and no Layout_Check row turns on Simulated_Mode. UQ1 misses the second Demo label for the same reason. `simulated-walk.test.ts` check (c) asserts the card is visible, not readable.

**Fix (task 1, frontend-dev).** Give the card's root `paper.paper`, `data-surface="paper"` and `data-paper=""`, as `LetterCard` does. Pass `showDemoLabel={false}` from `LiveWaitStep` (as for the Letter_Card, pinned by `wait-step.test.ts:29-30`). No CSS change; the print rules key on `.card`. Source test: the root carries `data-surface="paper"` and the paper class in every mode.

**Row (task 3, platform-dev).** `checkWaitRules` walks two extra paths at 1440×900 and 390×844: Simulated_Mode (the card is open at first render), and the virtual-passkey walk with the `card` choice and `[data-live-backup-offer]` pressed. CT1 and UQ1 run on both. Failing fixture: `{ colour: rgb(31,27,22), surface: rgb(11,9,18) }` = 1.15:1 and two Demo labels.

### A2: page titles

**Cause (confirmed).** `src/app/seal/page.tsx:9` is `pageMetadata(UI_COPY.pageMeta.live, "/seal")`; no `pageMeta.seal` exists in `src/components/ui/copy.ts:46-77`. `route-metadata.test.tsx:34-51` never imports the `/seal` page, so the duplicate passed. `/how-it-is-sealed` has the title "How a letter is sealed · Revenant" and the h1 "How the seal works" (`HOW_COPY.heading`, `how/copy.ts:21`). The footer link says "How a letter is sealed", so the h1 is the odd one.

**Fix (task 2, frontend-dev).** Add `pageMeta.seal` with the text of Requirement 4.1 and use it on `/seal`. Change `HOW_COPY.heading` to "How a letter is sealed" (pinned by `how-it-is-sealed/page.test.tsx:38`). Add `/seal` to the uniqueness list in `route-metadata.test.tsx`.

**Side finding, not fixed.** `/l/<unknown id>` answers 404 with the h1 "No letter here" and the title "Your letter · Revenant", because `generateMetadata` runs before `notFound()`. A judge does not reach it from any link.

### A3: the Top_Bar moves between pages

**Causes (confirmed).**

1. `scene.module.css:708-711` sets `.controls { order: 0; margin-left: 0 }` inside the 900 px block, which removes the base `margin-left: auto` (line 244). Nothing pushes the Controls_Group to the inline end. On persona pages the notice has `flex-grow: 1` (line 721) and fills the row, so the controls land at the end there only.
2. `src/app/demo/page.tsx:36` passes `demo={false}` and draws `<DemoLabel/>` in the page (lines 38-40), measured at y 109..131.
3. `/l/[id]`: `page.tsx:49` passes `controls="none"`, and `OpeningFlow.tsx:366` puts the flow in `region` mode, so `CeremonyRoot.tsx:465-473` draws the Motion_Control as a desk button at the top of the region (188 px wide, its own row at 390×844), and `OpeningFlow.tsx:368` draws the DEMO label on the next row. The chip is off in the bar because the server page cannot know the letter kind before the client fetch.
4. Phone: `scene.module.css:371-378` puts the controls first and the brand second below 600 px, so the Wordmark's x depends on how many controls the route has (x 116, 164 or 68 at 390 px). The rule was made for the old Ghost at the right of the frame (GT1). Since spec 15 the Ghost is centred in the column.

**Why the checks missed it.** No row compares the Top_Bar across routes. B1.2 compares slots across steps of `/demo/live` only. G3 compares the bar's margins but runs only after a persona Stage current builds no longer show, at polish level. DL1 counts Demo labels, not where they are. `/l/[id]` has no Top_Bar row.

**Fix, part 1 (task 4, frontend-dev).** Restore `margin-left: auto` on `.controls` at every width; below 600 px put the brand first and the Controls_Group last, at the inline end, with the 44×44 controls kept. `/demo` passes `demo` and drops its in-page `DemoLabel`. Update `topbar-phone-placement.test.ts`, `topbar-slot-css.test.ts` and `src/app/demo/page.test.tsx` to the new rule.

**Fix, part 2 (task 5, frontend-dev).** `/l/[id]` passes `controls="calm"`, so the Top_Bar holds the Motion_Control and Skip through the existing `useSequence` wiring, and the non-embedded live flow passes `controls="host"` to `CeremonyRoot` instead of `region`. `host` already renders no Calm and no Skip in the region and keeps the default Stage announcement. `topbar` must not be used: it also turns on the persona Step_Track and persona step announcements (`CeremonyRoot.tsx:331,340`), which would draw a second track over `/l/[id]`'s own Unlock · Remember · Receipts track. A small context in `SceneShell`, in the style of `StageReportContext` and `SoundSlotContext`, lets the opening flow turn the Demo_Chip on once the letter header says it is a live demo letter. `OpeningFlow.tsx:368` stops drawing its own `DemoLabel`. Real letters never set it.

**Row (task 6, platform-dev).** TB1 reads, per route and size, the boxes of `[data-topbar]`, the Wordmark, the Demo_Chip, the Controls_Group and the Motion_Control, and any Demo label outside the bar. The verdict `tb1Failures(readings)` is pure: it fails when two routes at one size differ by more than 1 px in the Wordmark's left or the Controls_Group's right, when a Motion_Control is outside `[data-topbar]`, when a Demo label is outside the bar on a demo page, or when a control box lies below the bar's bottom and above the page content. Failing fixture: the 1440×900 and 390×844 boxes above.

### A4: the landing hero and the band above the footer

**What is drawn today (confirmed).** At 900 px and wider, `src/app/page.tsx:74-76` renders `<LandingBackdrop><Ghost gradientId="ghost-body-landing"/></LandingBackdrop>`: a ghost alone in an absolute layer with its centre at 72% of the frame (`landing.module.css:518-548`), measured at x 812..1262, y 115..655, `ghostHasEnvelope: false`. The Hero_Envelope is `<div data-block="seal"><HeroEnvelope/></div>`, the last child of the text column (`LandingHero.tsx:92-94`), after the buttons and the real-seal link. The soil strip sits under the 544 px column only (x 40..584, y 859..985), not under the ghost. Below 900 px the ghost layer is `display: none`.

**Why the envelope falls below the fold (confirmed).** The hero is one flex column capped at `--content-column-max` = `min(34rem, 46vw)` = 544 px, in source order eyebrow, headline, sentence, actions, real-seal link, seal. Only below 600 px does CSS move the seal before the buttons. At 1440×900 and 1280×800 the seal block spans y 664..953 and the seal 740..907. The two extra blocks on Production (the second button with `RP_ID`, the real-seal link with `REAL_SEALING=on`) add about 128 px. The first headline sentence is `white-space: nowrap` at 900 px and wider (`landing.module.css:294-296`) and runs to x 860, past its 504 px box and into the ghost's box.

**Why the checks missed it.** BTN, the "landing in view at 1280×800" blocker, measures only the primary button. LS1 requires the seal in the First_Viewport but only at 1440×900 and 390×844, and `report()` maps it to polish because it is in neither `SPEC15_CHECKS` nor `S20_CHECKS`; `tools/qa/part-d-walk-record.txt:890` records it as polish. H1.6 fails and is in the Layout_Gate_Baseline. LG1 requires the ghost on home and is kept.

**The band above the footer (confirmed).** Two reserves stack between the last content and the footer on every route: `.main { padding-bottom: var(--soil-clear) }` (`scene.module.css:43`; 142 px at 1440×900, 83.5 px at 390×844) and `.site-footer::before { height: 6rem }` (`globals.css:189-193`, added for issue #199, persona Stage content overflowing the Scene at 360×640). Measured Footer_Gap: 238 px at 1440×900 on `/`, `/demo`, `/demo/live`, `/seal`, `/how-it-is-sealed` and the persona page; 224 px at 1280×800; 179 px at 390×844. Where soil is drawn at the page bottom, the `--soil-clear` part is covered by the soil and only the 96 px spacer reads as empty. No row measures this.

**JavaScript off (confirmed).** The first render has the same boxes as with JavaScript, no soil canvas (it loads by dynamic `import()`), the ghost settled by the `<noscript>` rule, and a Motion_Control that does nothing until JavaScript loads.

**Fix, part 1 (task 9, frontend-dev).** A new `LandingGhost` in `src/components/landing/` draws the shared `Ghost` holding the `HeroEnvelope` in front of its body (the opening flow already draws a ghost carrying the envelope: `PersonaGhost` passes the held `Envelope` through to `Ghost`'s `children`, which render in `.heldSlot` inside the bob; reuse that slot and its geometry by rendering `Ghost` directly, not `PersonaGhost`, and not a new drawing. `LandingGhost` stays a server component, so `/` keeps R9.15: no `PersonaGhost.tsx` or `eyes.ts` in its import graph and no ceremony providers. No landing component renders it; `page.tsx` does, in part 2), marked `data-landing-ghost-holds`. Because `imports.test.ts` requires every landing file to be reached from a route, task 9 adds one temporary exemption for `LandingGhost.tsx`, naming task 10 as the reason; task 10 removes it when `page.tsx` wires the component. At 900 px and wider, the column's `[data-block="seal"]` is hidden when `body:has([data-landing-ghost-holds])`, so `main` stays correct before and after task 10. The hero becomes two columns at 900 px and wider: text at the inline start, the ghost in the light on a soil strip that spans under it at the inline end, sized so that at 1280×800 the ghost, envelope, h1 and primary button all fit in the First_Viewport. The first headline sentence stays on one line at 1440 px (blocker R5.4 in `SPEC15_CHECKS` requires it); the text column is made wide enough that this line ends inside its own box and left of the ghost's drawn box. Below 900 px nothing changes. `.main` reserves `--soil-clear` only when the scene draws its soil strip at the bottom (`.scene:has(> [data-soil-strip])` or a `data-soil-bottom` attribute set by `SceneShell`). Exactly one `[data-landing-seal]` is visible at every width; the hidden column copy stays in the markup, so the LS1 and HC1 readers must pick the visible one.

**Fix, part 2 (task 10, platform-dev).** `src/app/page.tsx` renders `<LandingGhost/>` as the backdrop's child in place of the bare `Ghost`. `globals.css` replaces the fixed 6 rem footer spacer with 2 rem, and keeps the #199 case clear with `margin-block-start` only where Stage content can overflow the Scene (the persona and live flows), measured at 360×640. Rows: LS1 becomes a blocker at 1280×800 and 1440×900; HC1 (`hc1Failures`: the Hero_Envelope box lies inside the Landing_Ghost body box, the seal box inside the envelope, and no headline line box intersects either); FG1 (`fg1Failures`: Footer_Gap at most 64 px). Failing fixtures: the boxes above. The H1.6 baseline entry is removed if the fix makes it pass.

### A5: two headings on the Wait_Step

**Cause (confirmed).** `LiveStepper.tsx:169-173` draws `<h2 data-step-heading tabIndex={-1}>{stepName(step, mode)}</h2>` when `stepperDrawsHeading(step)` is true, which `live-steps.ts:196-203` returns for `wait` only. Then `SealPage.tsx:361-377` adds `stepHeading(view.step)`, which returns `<h1 class="liveHeading">Seal your own letter</h1>` for every demo step after Press the seal (`SealPage.tsx:614-628`). Measured on Wait: h2 "Wait" at y 187, h1 "Seal your own letter" at y 240. `/seal` has one h1 on its Keep_Step.

**Fix (task 1, frontend-dev, with A1).** `stepperDrawsHeading` returns false for every step. `stepHeading("wait")` returns the h1 with `data-step-heading` and `tabIndex={-1}`, so the focus rule of `LiveStepper.tsx:87-106` finds it. Re-record `wait--sealed-backup.html` and `wait--sealed-passkey.html`; no other golden changes. Update `SealPage.test.tsx:289-295` (keeps the h1) and `live-steps.test.ts:194-205` (no step draws a stepper heading).

**Row (task 3, platform-dev).** WH1, as in Requirement 7.3.

**Noted, not fixed.** On the Remember step before unlock, the page h1 "Seal your own letter" sits at y 187 and the opening flow's h1 "Unlock your letter" at y 957, far apart. Requirement 1.6 keeps step structure; the Last_Walk reports it if it reads as a Blocker.

### A6: Receipt_Cards

All files are frontend-dev's: `ReceiptCard.tsx`, `reveal.module.css`, `ceremony/figures/NumberLine.tsx`, `line-labels.ts`, `figures.module.css`, `ceremony/constants.ts`, `FormulaLine.tsx`.

**(a) Trailing separator (confirmed).** `ReceiptCard.tsx:171-187` renders the meta line as `<span.period/> " · " <span.region/> " · " <span.fixtureLabel/>`, with the separators as bare text nodes after each item, and `.fixtureLabel` is `display: inline-block` (`reveal.module.css:443`), about 279 px wide. It never fits after "U.S. · ", so it wraps alone and the separator stays at the end of the line above. At 1024 px the At opening period itself splits.

**(b) Labels away from their ticks, and run together (confirmed).** `NumberLine.tsx:134-160` measures `root.clientWidth` in a layout effect, on `document.fonts.ready` and on window `resize` only. Ticks are drawn in percent of the line; labels in px from the measured width. The pure placement with a width of 280 px reproduces the Production label positions at 1440×900 exactly (19.6, 200.8, 57.6 px) on a 492 px line whose ticks sit at 82, 410 and 99 px. 280 px is the `minmax(280px, 1fr)` track of the receipts split while the column is still capped; the column widens later through `.personaColumn:has(...)` with no window resize. Which parent was narrow at mount is likely, not measured. Separately, `LINE_LABEL_GAP_PX = 6` lets two labels 7 px apart read as one phrase: a sweep of remembered values found gaps under 10 px in 72 of 337 cases at 492 px.

**(c) At opening drops a row (confirmed).** `line-labels.ts` tries row plans lowest-deepest first (56-68), and rule 3 (144-147) forbids a deeper tick crossing a label above it. When the remembered tick is within a label width of At opening, the plan that drops the reader's label fails, because the At opening label contains the reader's tick, so At opening drops instead.

**(d) Formula after Source (confirmed, by design).** `ReceiptCard.tsx:346-354` renders the Number_Line, the change line, the closed `SourceControl` and then the formula, so the formula reads as part of the disclosure. Spec 09 R4.2 wanted the formula visible while Source is closed; that holds if it moves above Source.

**(e) Empty space (confirmed).** `.numberLine { height: 7.5rem }` (`figures.module.css:30-31`) reserves three label rows; labels use one or two. Measured 84.7 px below the lowest label with one row, 51.4 px with two.

**Why the checks missed it.** L1 fails only on intersecting label boxes, so 7 px apart passes. TK1 checks that ticks start on the axis and reach their label vertically, never that the tick's x lies inside its label. R6.1 is the same 6 px rule. `line-labels.property.test.ts` runs the placement on one consistent width, so it cannot see a stale one.

**Fix (task 7, frontend-dev).**

```ts
// src/components/ceremony/figures/line-layout.ts (new)
export type LineLayoutInput = {
  values: { then: number; now: number; remembered?: number };
  bounds: { lo: number; hi: number };                 // from numberLineGeometry
  labelWidths: { then: number; now: number; answer?: number }; // px, measured
  lineWidth: number;                                   // px, the line's current width
};
export type PlacedLabel = { x: number; width: number; row: number; tickX: number };
export type LineLayout = { then: PlacedLabel; now: PlacedLabel; answer?: PlacedLabel; rows: number; heightPx: number };
export function layoutNumberLine(input: LineLayoutInput): LineLayout;
```

`layoutNumberLine` places labels in a fixed order with `LINE_LABEL_GAP_PX = 12`: Then on row 0; At opening on row 0 if it fits beside Then, else row 1; the reader's label last, on the shallowest row where it fits. Each label is centred on its tick and clamped inside the line (`x = clamp(tickX - width / 2, 0, lineWidth - width)`), so it always contains its tick; collisions are solved by rows only. With three labels and up to three rows a placement always exists. A tick that reaches a deeper row is drawn behind the labels above it (labels keep their opaque background), so no tick crosses label text. `heightPx = firstRowTop + rows × rowPitch`. This replaces rule 3 of `line-labels.ts` (no deeper tick may cross a label above it), which is what forced At opening down when the reader's value was close to it. `NumberLine` observes its own root with a `ResizeObserver` (falling back to the window listener where it is missing), calls `layoutNumberLine` on each size change, and sets the line's height inline. In `ReceiptCard`, the meta line is a block at every width; `period · region` sits in one `white-space: nowrap` span; the Provenance_Badge sits on its own line as `display: block; width: fit-content`, so no separator precedes it; the formula renders after the change line and before `SourceControl`. Update `ReceiptCard.formula.test.tsx`, `line-labels.property.test.ts` and `constants.test.ts` to the new rules, naming each change.

**Row (task 8, platform-dev).** RF1 reads, per Receipt_Card, each Figure_Line's line boxes and their last text, each Scale_Label's box and its tick's x, the formula line's top against the Source `details` top, and the space between the lowest label and the line's bottom. Failing fixture: the 1440×900 readings above. L1, TK1 and R6.1 move to the 12 px gap in the same task.

### A7: the simulated warning three times

**Cause (confirmed).** `copy.ts` holds "A lost key means a lost letter. Revenant cannot recover it." in `warningSimulated`, `simulatedBackupRequired`, `simulatedKeyReminder` and `fallbackWarning`. With Simulated_Mode on, Press the seal renders `warningSimulated` in `[data-warning-text]` (`SealStep.tsx:188-190`), `simulatedBackupRequired` as the Backup_Choice note (`SealStep.tsx:206`, `BackupChoice.tsx:109-113`), and `simulatedNotice` (`SealStep.tsx:220-224`). The exact sentence shows twice. "After you leave or reload this tab, only the backup key opens the letter" shows three times. The "Skip it. A lost passkey means a lost letter." option label makes a third look-alike; it names a different key and stays. Every other screen shows the sentence at most once.

**Constraints.** `seal-copy-tone.test.ts:123-139`, `SealPage.simulated.test.tsx` and spec 20 Requirements 12.9 and 16.5 pin the repetition; this spec replaces them for these two keys.

**Fix (task 2, frontend-dev, with A2).** The two strings of Requirement 9.2. `seal-copy-tone.test.ts` drops `simulatedBackupRequired` from the lost-key list and `simulatedNotice` from the "leave or reload" list, and adds the once-per-screen count of Requirement 9.3.

### A8: left out

The request allows leaving A8 out if it cannot be done without risk. It cannot, in the time left:

- **Names.** `/demo/live`: Write · Press the seal · Wait · Remember · Break the seal · Receipts. `/seal`: Write · Press the seal · Keep. Persona letters with figures: Remember · Break the seal · Read · Receipts; Priya: the first three. `/l/[id]`: Unlock · Remember · Receipts, with the seal break, the letter and the figures all under "Receipts".
- **Pins.** Spec 16 Requirement 2.1 states all four tracks. About 20 unit test files, `live-walk-helpers.ts`, `live-walk.test.ts`, `real-walk.test.ts`, Layout_Check S1, ST1 and SI1, the Layout_Gate_Baseline, `journey-check.mjs` and all 24 `seal-page-demo` goldens.
- **Logic.** Three stage-to-step functions (`stepForStage`, `personaStepFor`, `letterTrackStep`) would have to agree on where Unlock, Break the seal and Read fall, while `/l/[id]` has no Break or Read step and the live stepper has no Unlock or Read step. The forward-only reducers hide a wrong mapping.

A safe order after judging: a spec amendment naming one opening sequence, then one shared constant and the mappings, then the goldens and baselines. A related small finding: `stepAnnouncement` (`ceremony/steps.ts:62-67`) uses `PERSONA_STEPS = 4` as the total, so Priya's live region likely says "of 4" over a three-step track. It touches the same names and is left with A8.

## Part B: limits and the Journey_Check

### Facts

| What | Where |
|---|---|
| Draft cap | `createDraft` (`letter-store/drafts.ts:72-134`): one advisory lock for demo and real prepares, deletes drafts older than 10 minutes, rejects when the count is over `DRAFT_CAP` with `429 {"error":"busy"}`. |
| Live seal cap | `storeLiveLetter` (`store.ts:279-286`): counts live rows in the last 24 hours against `LIVE_SEAL_CAP`, same response. Real seals have no cap. |
| Client on 429 | `src/components/live/api.ts:76,118` map 429 to `busy`; `LIVE_COPY` and `REAL_COPY` show "The live demo is busy right now. Nothing was sealed. Try again later. Your letter is still here." (and the real equivalent) with Try again. |
| Openings | `src/app/api/openings/route.ts` checks size (413), JSON and shape (400), ciphertext over 65,536 bytes (413), unknown letter (404), not openable (403), then inserts (201). It accepts persona, live and real letters. Rows go to the append-only `openings` table. |
| Client on openings failure | Any non-201 keeps the reader on Remember with their answers and shows "Your answers could not be recorded. Nothing has been revealed yet. Try again when you're ready." Nothing is revealed until a post succeeds. |
| Logging | The letter and openings routes and `letter-store` never log (`no-console.test.ts`). |
| Process | One `node server.js` (`Dockerfile:81`), `replicaCount: 1`. |
| Ownership | `src/app/api/letters/**`, `src/app/api/openings/**` and `src/lib/letter-store/**` are crypto-dev's. |

### The limiter (task 11, crypto-dev)

```ts
// src/lib/letter-store/rate-limit.ts (new, server-only guard like clock.ts)
export type Window = { limit: number; windowMs: number };
export type Bucket = { name: string; windows: Window[] };
export interface Limiter {
  /** True if one more unit for `key` fits in every window of `bucket` at `now`. Records nothing. */
  allows(bucket: Bucket, key: string, now: number, units?: number): boolean;
  /** Records `units` (default 1) for `key` in `bucket` at `now`. */
  record(bucket: Bucket, key: string, now: number, units?: number): void;
}
export function createLimiter(opts?: { maxKeys?: number }): Limiter; // maxKeys default 50_000
export function clientKey(headers: Headers): string | null; // null: no forwarding header, not limited
export const limiter: Limiter;            // the process-wide instance
export function resetLimiterForTests(): void;
export const LIMITED_RESPONSE: { status: 429; body: { error: "busy" } };
```

- **Windows.** Each key keeps, per bucket, a list of `(time, units)` entries. `allows` drops entries older than the longest window and sums the rest per window. The list per key is bounded by the largest window limit, so memory per key is small.
- **Eviction.** A `Map` in insertion order; touching a key moves it to the end; when the map holds `maxKeys`, the first key is dropped.
- **Order in a route.** Parse nothing, read `clientKey(request.headers)`, `allows` → if false, return the Limited_Response. Otherwise run the route as today. `record` runs only when the route reaches its success response (the prepare's draft is created, the seal is stored), so a rejected request does not count (Requirement 10.2).
- **Limited_Response.** `json(429, { error: "busy" }, { "Retry-After": "600" })`, with `Cache-Control: no-store` from `http.ts`. `http.ts` `json()` gains an optional headers argument.
- **Buckets** (constants in `rate-limit.ts`): `prepare` (20 per 10 min, demo and real share it), `demoSeal` (10 per 10 min, 50 per 24 h), `realSeal` (5 per hour, 10 per 24 h).
- **`clientKey`.** The last non-empty comma-separated entry of `X-Forwarded-For`, trimmed; else `X-Real-IP`, trimmed; else `null`, and the route skips every Client_Limit. Never throws. Never logged.
- **Tests.** `route.test.ts` files for the four routes call `resetLimiterForTests()` in `beforeEach`, so existing responses are unchanged.

### Openings (task 12, crypto-dev)

- Buckets: `openingsClient` (30 per 10 min), `openingsClientBytes` (2 MiB per 24 h, in ciphertext bytes), `openingsPersonaBytes` (8 MiB per 24 h per letter), `openingsLetter` (10 per hour per letter) and `openingsLetterBytes` (1 MiB per 24 h per letter) for live and real letters.
- Order: the client count check runs first, before the body is read. The byte checks run after the ciphertext is decoded (its length is known) and after the letter is found and openable (its kind is known), before the insert. `findLetter` returns the letter's kind (`persona`, `live`, `real`) with no schema change: `demo_letters.kind` already exists, and a row from `letters` is `real`.
- `record` runs after the insert succeeds, for every bucket that was checked, with the ciphertext byte count for byte buckets.
- Worst case with these numbers: three persona letters add at most 24 MiB a day, and one client at most 2 MiB a day of openings, so filling the 5 Gi volume before 29 January 2027 would need many distinct addresses every day.

### J11 and J12 (task 13, platform-dev)

`journey-check.mjs` is plain Node and cannot import the TypeScript Live_Walk helpers, so J11 copies the selectors it needs from `simulated-walk.test.ts` and `live-walk-helpers.ts` into a small block of constants with a comment naming their source. J11 at 1440×900:

1. Open `/demo/live`, choose "A blank page", type `LIVE_LETTER`, answer the default question with a fixed line, go to Press the seal.
2. Tick the Simulate_Control, wait for the press to be ready, press the Seal_Button twice (create, set).
3. On the Wait_Step, read the key text from the open Backup_Key_Card into a variable and the letter link from the Letter_Card.
4. Wait until the countdown ends (at most 45 s).
5. Open the letter link in a new browser context, enter the key, unlock, answer each Remember question with a fixed line, record, break the seal (the Seal_Button under the held seal), and wait for `[data-receipts]` (at most 60 s from unlock).

J11 joins `ALL_CHECKS`, the default list. J12 is the same walk with "Seal with a backup key instead", the "I have saved this key" box and "Seal with this key", reading the key from the Backup_Fallback screen. Both fail with the last step reached. Neither prints, saves or names the key. The scheduled workflow already lists J11 when the script has it (Owner_Step); J12 goes in a new `ON_DEMAND_CHECKS` list and runs only with `--require J12`.

## Part C: evidence

### Done by the owner before task 1

- **C1.** Every open sub-item in specs 12 to 20 was judged against its merged pull request's commit body and the code on `main`: 278 ticked, 34 left open with "**Not done:**" and the reason. Spec 16 task 16 stays open: issue #524 is spec 15 task 15 and only carries copied spec 16 markers; PR #542 merged before spec 16's first PR. 15 task 16 and 16 task 17 (issue #525, not planned) carry the reason. In `08-judge-polish/later-tasks.md`, task 23 and 23.1 are ticked as done in spec 10 task 15, and task 24 carries "Not done" with what replaces it.
- **spec-sync.** `tick_text` now ticks the indented `- [ ]` sub-items under a ticked task, except a line with "**Not done:**", and stops at a heading or the next task. A test proves a tick run changes nothing in specs 12 to 20 after the audit. The test file's `unittest.main()` moved to the end, so running the file directly runs all eleven tests. spec-sync still reads the first marker of an issue body; reading every marker would tick spec 16 task 16 from #524's copied marker, which the audit shows is false.
- **C7.** The two command hooks had `timeout` inside `action`. The Kiro v1 schema puts it on the hook. Both were moved.
- **Steering.** `tone.md` and `structure.md` (the ghost on home holds the envelope), `tech.md`, `product.md` and `crypto.md` (per-client limits on the letter routes are in the MVP).

### Agent tasks

- **C2 (task 14, platform-dev).** 106 files match `*.property.test.*`; 40 carry an exact Property_Tag. 194 files use `fc.assert` or the name; 69 carry one. The task adds the Property_Tag to every untagged property file and to every other `fc.assert` file that implements a numbered design property, using the mapping from each file's adding pull request to its issue's spec task (for example `live-steps.oracle.property.test.ts` is spec 19 Property 1, "The demo reducer matches the `3bee3055` oracle"; `same-figure.property.test.ts` is spec 12 Property 3, "Same_Figure is exact, symmetric and reflexive", and its header wrongly names spec 03). Where a file's loose header names a spec, the header wins if that spec's design has the property. `timings.property.test.ts` (no fast-check; spec 07 calls it an example test) is renamed `timings.test.ts`. A new `src/lib/property-tags.test.ts` parses every design's "Correctness Properties" headings (including spec 17's "Property N: Bug Condition - …" form) and fails for a property file with no matching tag unless it is on a short exemption list with its reason.
- **C5 and C6, frontend half (task 15).** Remove the four reveal components with their tests and the `reveal.module.css` classes only they use (`fingerprint*`, `sealVerdict`, `authorTestimony*`, `remembered*`, `stagePanel`); update `retired-tokens.test.ts`, `answer-display-scan.test.ts`, `live-reveal-contrast.test.ts` and the three tests that import `RememberedAnswers` alongside live components. Remove `owner-check.md`, `owner-check-pr.md` and `owner-check-shots/`. Redo the three copy-test records.
- **C6, data half (task 16, data-dev).** Remove `src/lib/figures/merge.ts`, `merge.test.ts` and `merge.property.test.ts` (no non-test importer since PR #148), and fix the `respond.ts:62` comment: a failed database read answers 200 with the bundled fallback and `no-store` (asserted by `route.test.ts:281`), and 500 only when no series has a bundled figure.
- **C3 README, C4, C5 and C6, platform half (task 17).** README: the local run of Requirement 16 run on a clean clone; the "Built with Kiro" table and "Who wrote what" recounted with commands, stating the commit; no claim of Requirement 15.3. Remove `docs/writeup-gaps.md` and `docs/video-script.md`, and drop the video script from `docs-wording.test.ts`, `persona-docs.test.ts`, `no-fold-scan.test.ts` and `persona-dates-guard.test.ts`. Replace each `/home/...` path in the two `tools/qa` records with a path relative to the run's workspace (`<workspace>/...`). Fix the `vitest.config.ts` comment (`tsconfig.json` is `"jsx": "react-jsx"` since `49f23b25`) and the `.gitignore` comment (the bundles go to `dist/`, already ignored; drop the two `scripts/*.mjs` lines only if no build writes there).

## Part D: the last walk (task 18, platform-dev)

The walk reuses the Layout_Check and the Journey_Check against Production, and adds three on-demand Journey_Check rows that write to Production and so are never scheduled:

- **J13 seal-real.** `/seal` through the Keep_Step, with "Seal with a backup key instead" and a fixed one-line letter. It seals one real letter, which stays in the database for at least three months; the report names its id.
- **J14 readme-walk.** The README "Quick walk-through for judges" exactly as written, for `us-maya`, `eu-tomas` and `us-priya`, at 1440×900 and 390×844, with a screenshot after each step. Priya has no figures and no recall input; her steps follow her flow. Each persona walk stores one Opening_Record.
- **`--reduced-motion`.** Runs the browser contexts with `reducedMotion: "reduce"`.
- **`--no-js-shot`.** Loads `/` with JavaScript off at 1440×900 and saves the first render.

The task runs, in order: `layout-check --url https://revenant.devclef.se --only-sizes 1440x900,390x844`; `journey-check --url https://revenant.devclef.se --no-issue --reveal --require` every check including J11 to J14; J11, J12 and J14 again with `--reduced-motion`; `--no-js-shot`. It writes `tools/qa/last-walk-record.md` (every step, size, result and screenshot name; screenshots stay outside the repository), updates the README result line and its counts, and makes no product fix. Blockers become owner-added fix tasks (Requirement 20.7).

## Correctness Properties

*A property is a characteristic or behavior that should hold true across all valid executions of a system-essentially, a formal statement about what the system should do. Properties serve as the bridge between human-readable specifications and machine-verifiable correctness guarantees.*

The pure parts of this spec are the Number_Line layout, the limiter and its key, the openings budgets, and the verdict functions of the new rows. Layout on a real page, contrast, focus and the walks need a browser and are covered by the rows and the Last_Walk. Copy counts and metadata are example tests.

Reflection on overlap. Requirement 8.3's clauses are two properties: spacing within rows, and each label's relation to its own tick and the line (the tick drawn behind labels is CSS, checked by RF1). Requirement 8.4 (who drops a row) and 8.5 (height) are separate failure modes. Requirements 10.2, 10.3 and 10.5 are one statement about the limiter over request sequences; 10.1's key derivation is separate. Requirements 11.1 to 11.3 are one budget property. The four row verdicts each get one property; WH1 and RF1 have small finite inputs and are example tests.

### Property 1: Scale_Labels never crowd each other

*For any* then, now and optional remembered value inside the bounds (equal values included), any label widths from 24 to 120 px, and any line width from 240 to 760 px including each Checked_Width's line width, `layoutNumberLine` places no two labels in one row with less than 12 px between them.

**Validates: Requirements 8.2, 8.3**

### Property 2: Every Scale_Label sits over its own tick, inside the line

*For any* input of Property 1, every placed label satisfies `x ≤ tickX ≤ x + width` and `0 ≤ x` and `x + width ≤ lineWidth`, where `tickX` is the value's position times the same `lineWidth`.

**Validates: Requirements 8.2, 8.3**

### Property 3: The reader's label never pushes Then or At opening down

*For any* input of Property 1, Then is on row 0; At opening is on row 0 exactly when it fits there beside Then, else on row 1; and the rows of Then and At opening are the same with and without a remembered value.

**Validates: Requirement 8.4**

### Property 4: The Number_Line reserves no empty row

*For any* input of Property 1, `rows` equals one plus the deepest row used, and `heightPx` equals the first row's top plus `rows` times the row pitch.

**Validates: Requirement 8.5**

### Property 5: Up and down are laid out alike

*For any* input of Property 1, swapping the then and now values gives the same rows for every label, each label still over its own value's tick, and no output field that depends on whether the value rose or fell.

**Validates: Requirement 8.8**

### Property 6: The limiter never admits more than its windows allow

*For any* bucket of one or two windows, any sequence of up to 200 calls of `allows` then `record` (recording only when `allows` is true) with keys from a set of 1 to 5 and non-decreasing times over 48 hours, the number of recorded units for any key in any window of the bucket never exceeds the window's limit; a call rejected by `allows` changes no later answer; and with `maxKeys` set to N, after N + 1 distinct keys the least recently seen key has no entries.

**Validates: Requirements 10.2, 10.3, 10.5, 11.3**

### Property 7: The Client_Key is the address the nearest proxy wrote

*For any* header set with an `X-Forwarded-For` of 0 to 5 comma-separated entries with any spacing, and an optional `X-Real-IP`, `clientKey` returns the trimmed last non-empty `X-Forwarded-For` entry, else the trimmed non-empty `X-Real-IP`, else `null`, never throws, and never returns a string containing a comma.

**Validates: Requirement 10.1**

### Property 8: Opening records stay inside their budgets

*For any* sequence of up to 300 openings requests with client keys from 1 to 4, letter ids from 1 to 4 each of kind `persona`, `live` or `real`, ciphertext sizes from 1 to 65,536 bytes and non-decreasing times over 48 hours, run through the openings limit check and `record`, the stored bytes per persona letter in any 24 hours are at most 8 MiB, per other letter at most 1 MiB and at most 10 records per hour, and per client at most 2 MiB and at most 30 records per 10 minutes; and every request the check rejects returns the same Limited_Response.

**Validates: Requirements 11.1, 11.2, 11.3**

### Property 9: TB1 fails exactly on a moved Top_Bar

*For any* set of 2 to 7 route readings at one size, `tb1Failures` returns no failure if and only if every Wordmark left edge and every Controls_Group right edge are within 1 px of the others, every Motion_Control box is inside its bar, and no demo page has a Demo label outside its bar.

**Validates: Requirements 5.2, 5.3, 5.4, 5.5**

### Property 10: FG1 and HC1 follow their thresholds

*For any* footer and last-content boxes, `fg1Failures` fails exactly when the gap exceeds 64 px. *For any* envelope, seal, ghost-body and headline-line boxes, `hc1Failures` fails exactly when the envelope is not inside the ghost body, the seal is not inside the envelope, or a headline line box intersects the ghost body or the envelope.

**Validates: Requirements 6.2, 6.5, 6.6**

## Error Handling

| Situation | Behaviour |
|---|---|
| A Client_Limit or Letter_Limit is reached | Limited_Response. Nothing written. The browser shows its existing calm state; the reader's letter or answers stay on screen. |
| No forwarding header (local runs, tests, in-cluster calls) | No Client_Key; Client_Limits are skipped. Letter_Limits on openings still apply. Tests reset the limiter between cases. |
| The app restarts | Counts start empty. The global caps still hold. |
| The limiter map is full | The least recently seen key is dropped. No request fails because of the map. |
| `ResizeObserver` is missing | `NumberLine` keeps the window `resize` and `fonts.ready` measurement it has today. |
| JavaScript is off on `/` | The server render shows the full composition; the soil canvas is absent; the ghost is settled. |
| The Demo_Chip context has no provider (`/l/[id]` server render) | No chip until the client knows the letter is a demo letter; a real letter never shows one. |
| J11 or J12 times out | The check fails with the last step reached; no key is printed. The scheduled run opens or updates the Journey_Issue. |
| The Last_Walk finds a Blocker | The owner adds a fix task and a new walk task to this spec. |

## Testing Strategy

Vitest in Node with no DOM library, `renderToStaticMarkup`, pure function tests, source scans and fast-check, as in specs 17 to 20. Every `fetch` is stubbed and `DATABASE_URL` is unset in unit tests. Each property test runs at least 100 times and starts with its Property_Tag, for example:

```ts
// Feature: 21-last-walk, Property 1: Scale_Labels never crowd each other
```

| File | Property | Task |
|---|---|---|
| `src/components/ceremony/figures/line-layout.property.test.ts` | 1, 2, 3, 4, 5 | 7 |
| `src/lib/letter-store/rate-limit.property.test.ts` | 6, 7 | 11 |
| `src/lib/letter-store/openings-limit.property.test.ts` | 8 | 12 |
| `src/lib/layout-check-tb1.property.test.ts` | 9 | 6 |
| `src/lib/layout-check-fg1-hc1.property.test.ts` | 10 | 10 |

Example tests per task are listed in `tasks.md`. The Live_Walks under `src/test/integration/` keep running with `WALK=1`; a task that changes a flow they walk runs them and lists the result.

## Path ownership

From `.github/agents.json`. frontend-dev: `src/components/**`, `src/app/**/*.tsx` (including `src/app/seal/page.tsx`, `src/app/demo/page.tsx`, `src/app/l/[id]/page.tsx`), `content/personas/**`. platform-dev: `src/app/page.tsx`, `src/app/globals.css`, `src/lib/*.ts`, `src/lib/*.test.ts`, `src/test/**`, `README.md`, `docs/video-script.md`, `docs/writeup-gaps.md`, `tools/qa/**`, `*.config.*`, `.gitignore`. crypto-dev: `src/app/api/letters/**`, `src/app/api/openings/**`, `src/lib/letter-store/**`. data-dev: `src/lib/figures/**`, `src/app/api/figures/**`. Test files under `src/` are shared, and a shared test may be deleted only by the role that owns its path. Owner-only: `.kiro/**`, `.github/**`, `tools/agents/**`, `tools/dispatcher/**`, `tools/hooks/**`, `scripts/check.sh`, `docs/kiro-writeup.md`.
