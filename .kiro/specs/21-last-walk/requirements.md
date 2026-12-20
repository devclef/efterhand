# Requirements Document

Spec: 21 The last walk

## Introduction

This is the last spec before the Kiroween deadline, Friday 4 December 2026, 2:00 PM Pacific. Judges will use the production site `revenant.devclef.se` until late January 2027. The spec repairs what a judge sees in the first five minutes, keeps the demo available through judging, and makes the repository's Kiro evidence exact. It adds no feature.

The spec has four parts, in this order. Main is shippable after every task, so the spec can stop after any part.

- **Part A (Requirements 3 to 9).** Defects on the judge path, each observed on production on 1 December 2026 in Chromium at 1440×900 and 390×844, each paired with a check that fails on the unfixed `main` and passes after the fix, the way spec 17 pairs them.
- **Part B (Requirements 10 to 12).** Availability through judging: per-client limits in front of the live demo routes and the openings route, and a Journey_Check walk that seals and opens a letter on production every six hours.
- **Part C (Requirements 13 to 19).** Evidence and paperwork. Kiro usage is a judging criterion, so every claim in the repository must be true on the day of submission.
- **Part D (Requirement 20).** The last walk on production, after everything else is merged and deployed. Zero blockers is the acceptance criterion.

The root cause of every Part A defect was found before this spec was written. `design.md` records each cause, marked "confirmed" (measured in a browser) or "likely" (read from the code), and why the existing checks missed it.

### Rules this spec replaces

- **Spec 15 Requirement 5.5** ("It SHALL NOT appear on home …") and **Requirement 6.1** ("The home page and `/demo` SHALL be built as in the prototype, with the envelope on soil and no ghost"), for `/` only: replaced by Requirement 6. The ghost on home holds the sealed envelope, as in `docs/readme-hero@2x.png`. `/demo` keeps the envelope on soil and no ghost. The owner put the ghost back on home in PR #611 and made the README image on 24 November 2026; the steering is updated to match (see "Owner steps" in `tasks.md`).
- **The phone Top_Bar order** pinned by `topbar-phone-placement.test.ts` (controls first, `margin-left: 0` below 600 px): replaced by Requirement 5. Spec 15 Requirement 5.1 (wordmark and Demo_Chip at the inline start, controls at the inline end, on every page) is restored at every width.
- **Spec 20 Requirement 12.9 and Requirement 16.5, as they apply to `LIVE_COPY.simulatedBackupRequired`**, and the spec 20 assertion that `LIVE_COPY.simulatedNotice` says "leave or reload": replaced by Requirement 9. The facts stay on the screen, once each.
- **The 6 px minimum gap between Scale_Labels** (`LINE_LABEL_GAP_PX` in `src/components/ceremony/constants.ts`, the spec 10 R6 property in `line-labels.property.test.ts`, Layout_Check row `R6.1`): replaced by Requirement 8.
- **The formula after the closed Source disclosure** (the order pinned by `ReceiptCard.formula.test.tsx`): replaced by Requirement 8. The formula stays visible and outside the disclosure.
- **The "Not in the MVP: … rate limiting" lines** in `tech.md`, `product.md` and the `crypto.md` threat model: replaced by Requirements 10 and 11, with the steering updated by the owner.

## Glossary

- **Production**: `https://revenant.devclef.se`, deployed by the owner's Fleet repository from the image built on `main`.
- **Checked_Sizes**: 1440×900, 1280×800, 390×844 and 360×640 CSS px. **Checked_Widths**: 360, 390, 768, 1280 and 1440 CSS px.
- **First_Viewport**: the part of the page inside the viewport before any scroll.
- **Layout_Check**: `tools/qa/layout-check.mjs`, with its rule module `tools/qa/layout-rules-17.mjs` and the gate `tools/qa/layout-gate.mjs` that CI runs through `scripts/check.sh`.
- **Layout_Gate_Baseline**: `tools/qa/layout-gate-baseline.json`, the list of known blockers the gate ignores.
- **Journey_Check**: `tools/qa/journey-check.mjs`, run on Production every six hours by `.github/workflows/journey-check.yml`.
- **Live_Walk**: the browser walks under `src/test/integration/` (`npm run live-walk`, `simulated-walk.test.ts`, `backup-only-walk.test.ts`), skipped unless `WALK=1`.
- **Blocker**: a Layout_Check or Journey_Check failure that fails the run, or, in the Last_Walk, any step a judge cannot finish, any text a judge cannot read, or any rule of `data-integrity.md`, `neutrality.md` or `tone.md` broken on screen.
- **Top_Bar**: `src/components/ceremony/scene/TopBar.tsx`, the bar at the top of every page.
- **Wordmark**, **Demo_Chip**, **Motion_Control**: the Top_Bar's "REVENANT" link, its "DEMO" chip, and its "Stop motion" / "Turn motion back on" control.
- **Controls_Group**: the Top_Bar's group of the Skip slot, the Motion_Control and Sound.
- **Wait_Step**: the `wait` step of `/demo/live`, drawn by `LiveWaitStep`. **Keep_Step**: the last step of `/seal`, drawn by `SealedView real`.
- **Backup_Key_Card**: `src/components/live/BackupKeyCard.tsx`. **Letter_Card**: `src/components/live/LetterCard.tsx`.
- **Simulated_Mode**: the opt-in simulated passkey on `/demo/live` (spec 20 Part B).
- **Receipt_Card**: `src/components/reveal/ReceiptCard.tsx`, one figure's card on the receipts.
- **Figure_Line**: the "Then" or "At opening" row of a Receipt_Card: label, value and unit, period, region and the Provenance_Badge.
- **Provenance_Badge**: the "historical record, retrieved {date}" or "fixture data" badge on a Figure_Line.
- **Number_Line**: `src/components/ceremony/figures/NumberLine.tsx`, the scale on a Receipt_Card. **Scale_Label**: one of its labels: "Then", "At opening" and the reader's remembered value.
- **Landing_Hero**: the hero of `/` (`LandingHero.tsx`). **Landing_Ghost**: the ghost drawn on `/` at 900 px and wider. **Hero_Envelope**: the sealed envelope on `/` (`HeroEnvelope.tsx`, `[data-landing-seal]`).
- **Footer_Gap**: the vertical distance from the bottom of the last content box of a page (or of the soil strip, where one is drawn at the bottom of the page) to the top of the footer's first line of text.
- **Client_Key**: the address a request came from: the last entry of `X-Forwarded-For`, else `X-Real-IP`. A request with neither has no Client_Key and is not limited.
- **Client_Limit**: a count of allowed requests for one Client_Key in a rolling window. **Letter_Limit**: a budget of allowed opening records, or of their bytes, for one letter in a rolling window.
- **Limited_Response**: HTTP 429 with the body `{"error":"busy"}` and a fixed `Retry-After` header. It is the response the existing caps already send.
- **Opening_Record**: one row appended by `POST /api/openings`.
- **Property_Tag**: the comment `// Feature: <spec>, Property N: <title>`, with `<title>` copied from that spec's `design.md` "Correctness Properties".
- **Owner_Step**: work on a path no role owns (`.kiro/**`, `.github/**`, `tools/agents/**`, `tools/dispatcher/**`, `tools/hooks/**`, `scripts/check.sh`, `docs/kiro-writeup.md`), or work outside the repository (deploying). It is listed in `tasks.md` and opens no issue.
- **Last_Walk**: the run of Requirement 20.

## Requirements

### Requirement 1: What this spec does not change

**User Story:** As the owner, I want the last spec to repair and document only, so that nothing a judge relies on can break in the last days.

#### Acceptance Criteria

1. THE spec SHALL add, remove or rename no route path, and SHALL change no route's request schema or success response. The only route behaviour it adds is the Limited_Response of Requirements 10 and 11, from the routes that already answer it.
2. THE spec SHALL change no file under `src/lib/seal-format/`, `src/lib/crypto/`, `src/lib/db/` or `drizzle/`, no database table, trigger or migration, and `scripts/seal-personas*`.
3. THE spec SHALL reseal no persona, and SHALL leave `content/personas/personas.json`, every persona letter text and every sealed answer byte-equal.
4. THE spec SHALL add no product feature, and SHALL add no user-facing copy that grades, explains, scores, diffs or highlights the gap between what was remembered and what was sealed. New or changed user-facing strings are only those Requirements 4, 7 and 9 name.
5. THE spec SHALL add no `dependencies` or `devDependencies` entry, no environment variable read by non-test code, and no Helm chart change. Every limit in Part B is a constant in code.
6. THE spec SHALL change no step name and no step order in any Step_Track. Requirement A8 of the request (one set of opening steps) is left out; `design.md` "A8: left out" gives the reason.
7. WHEN any one task of this spec merges, THE commands `npx vitest run` and `bash scripts/check.sh` (with `CI` set, so the layout gate runs) SHALL exit 0 on the merge commit, and Production built from that commit SHALL be shippable.
8. THE tasks SHALL run in part order A, B, C, D. No task SHALL depend on a task of a later part, and no task of Parts A to C SHALL depend on a task of another part, so the owner can stop after any part or cut any Part A defect without blocking Parts B to D.

### Requirement 2: Every defect fix is paired with a check

**User Story:** As the owner, I want each repaired defect to be caught by a check if it ever returns, so that the last fixes stay fixed through judging.

#### Acceptance Criteria

1. FOR every defect of Requirements 3 to 9, THE spec SHALL name its bug condition and its unchanged behaviour, and SHALL pair its fix with a check: a Layout_Check row run as a blocker, or, where the defect is not about layout, a unit or property test.
2. EACH new Layout_Check row SHALL be a pure verdict function in `tools/qa/` plus a browser reader, with a unit test under `src/lib/` that holds the measurement taken on the unfixed `main` (the numbers in `design.md`) as a failing fixture and the post-fix measurement as a passing fixture. Each failure message SHALL name the element, the measured value and the threshold.
3. EACH new Layout_Check row SHALL land in a task after its fix, so the layout gate stays green on `main`. The gate runs 1440×900 and 390×844; rows at the other Checked_Sizes run in each task's own layout run and in the Last_Walk. No row SHALL be added to the Layout_Gate_Baseline. A task MAY remove baseline entries its fix makes pass.
4. THE existing Layout_Check and Journey_Check rows SHALL keep passing, except the rows this spec replaces, which change in the same task as the behaviour they pin. No row SHALL be loosened.

### Requirement 3: The Backup_Key_Card is readable (A1)

**User Story:** As a judge who sealed with the simulated passkey, I want to read my backup key card, so that I know what it is and can print it.

Bug condition: `S.step ∈ {wait} AND S.backupKeyCard.visible AND EXISTS t IN S.backupKeyCard.textAndControls : contrast(colour(t), surfaceOf(t)) < threshold(t)`. Observed on Production: the title, the description lines, the link label, the link, the QR hint and "Print or save as PDF" are `rgb(31, 27, 22)` on `rgb(11, 9, 18)`, 1.15:1; the card's Demo label is 1.96:1; at 1440×900 and 390×844, with Simulated_Mode and after "Show my backup key card".

#### Acceptance Criteria

1. WHEN the Backup_Key_Card shows on the Wait_Step, in Simulated_Mode or after "Show my backup key card", THE Backup_Key_Card SHALL paint its own paper surface, and every text node and control in it SHALL meet 4.5:1, or 3:1 for text of 24 px or larger or 18.66 px bold and for control boundaries, against the surface it is drawn on, at the Checked_Sizes.
2. WHEN the Backup_Key_Card shows on the Wait_Step, THE Wait_Step SHALL show one Demo label in total (the Demo_Chip), as UQ1 requires.
3. THE Layout_Check SHALL run CT1 and UQ1 on the Wait_Step with the Backup_Key_Card open, reached once with Simulated_Mode and once with the passkey walk and the `card` choice followed by "Show my backup key card", at 1440×900 and 390×844, as blockers. With the unfixed `main` reading (1.15:1, 1.96:1, two Demo labels) the verdicts SHALL fail.
4. THE Keep_Step on `/seal` SHALL CONTINUE TO show the Backup_Key_Card on paper with no Demo label, as today.
5. THE Wait_Step's desk panel SHALL CONTINUE TO paint no paper (issue #588). The key box, the QR code, the print rules, the `#k=` fragment link, the card's no-request and no-storage rules, and the card being open at first render in Simulated_Mode SHALL CONTINUE unchanged.

### Requirement 4: Each page has its own title (A2)

**User Story:** As a judge with several tabs open, I want each tab's title to say what the page is, so that I don't mistake the real letter page for the demo.

Bug condition: `S.route = "/seal" AND S.title = "Seal a demo letter · Revenant"`, or `S.route = "/how-it-is-sealed" AND S.h1 ≠ S.titleWithoutSuffix` (title "How a letter is sealed · Revenant", h1 "How the seal works").

#### Acceptance Criteria

1. THE `/seal` page SHALL have the title "Seal a letter · Revenant" and the description "Write a letter to your future self, seal it, and open it on the date you choose." from a new `UI_COPY.pageMeta.seal` entry, and SHALL NOT reuse `pageMeta.live`.
2. THE `/how-it-is-sealed` page SHALL have the h1 "How a letter is sealed", equal to its title without " · Revenant" and to the footer link.
3. THE route metadata test SHALL include `/seal` and SHALL fail when two routes share a title.
4. EVERY other route SHALL CONTINUE TO have its current title and description, and the " · Revenant" suffix SHALL CONTINUE TO come from the layout template.

### Requirement 5: One Top_Bar layout on every page (A3)

**User Story:** As a judge moving between pages, I want the bar at the top to stay the same, so that the controls are where I last saw them.

Bug condition, for two routes `R1`, `R2` at the same size: `wordmark.left(R1) ≠ wordmark.left(R2)`, or `controlsGroup.right(R1) ≠ controlsGroup.right(R2)`, or the Motion_Control is outside `[data-topbar]`, or a demo page shows its Demo label outside the Top_Bar. Observed: at 1440×900 the Motion_Control sits at x 294..396 beside the logo on `/`, `/demo`, `/demo/live`, `/seal` and `/how-it-is-sealed` and at x 1173..1275 on persona pages; `/demo` draws its DEMO label in the page at y 109..131; at 390×844 on `/l/[id]` the Motion_Control is a 188 px button on its own row (y 132..176) below the bar and the DEMO label sits alone below it (y 185..207); the wordmark sits at x 116, 164 or 68 at 390 px depending on the controls present.

#### Acceptance Criteria

1. WHILE any of `/`, `/demo`, `/demo/live`, `/seal`, `/how-it-is-sealed`, `/demo/personas/<key>` (first Stage) and `/l/<id>` (unlock and Remember) shows at a Checked_Size, THE Top_Bar SHALL place the Wordmark at the inline start, the Demo_Chip (where shown) directly after it, and the Controls_Group at the inline end, with the persona notice between them on persona pages at 900 px and wider and in its strip under the bar below 600 px.
2. AT each Checked_Size, THE Wordmark's left edge SHALL be equal within 1 px on every route, and THE Controls_Group's right edge SHALL be equal within 1 px on every route.
3. ON every route, THE Motion_Control SHALL be inside `[data-topbar]`, including `/l/<id>`, and no control or Demo label SHALL take a row of its own between the Top_Bar and the page content.
4. ON `/demo`, THE Top_Bar SHALL show the Demo_Chip and the page SHALL show no other Demo label. ON `/l/<id>`, THE Top_Bar SHALL show the Demo_Chip once the letter is known to be a live demo letter, and SHALL show no Demo_Chip for a real letter. The opening flow SHALL draw no Demo label of its own.
5. THE Layout_Check SHALL add row TB1, run on the routes and states of criterion 1 at the Checked_Sizes as a blocker, that fails on any breach of criteria 1 to 4. With the unfixed `main` readings above, TB1 SHALL fail.
6. THE Skip slot SHALL CONTINUE TO be reserved and first in the Controls_Group. Icon controls SHALL CONTINUE TO be at least 44×44 px below 600 px. The persona notice SHALL CONTINUE TO show once. `/seal` and real letters SHALL CONTINUE TO show no Demo_Chip. Tab order SHALL CONTINUE TO equal DOM order. The Top_Bar height limits (56 px, 96 px on persona pages) SHALL CONTINUE TO hold.
7. THE Step_Track and its phone line ("Step n of N · Name") SHALL CONTINUE unchanged. Dots without visible labels below 600 px are the designed phone form (spec 15 Requirement 5.3), not part of this defect.

### Requirement 6: The landing hero reads as one picture, and no empty band sits above the footer (A4)

**User Story:** As a judge arriving on the home page, I want to see the ghost holding the sealed letter next to the headline, so that I understand Revenant before I scroll.

Bug condition: at 1280×800 or 1440×900 on `/`, the Hero_Envelope is not held by the Landing_Ghost, or any part of the Hero_Envelope or its seal lies outside the First_Viewport, or a headline line overlaps the Landing_Ghost's drawn box. Observed at 1440×900: the Landing_Ghost at x 812..1262, y 115..655 holds nothing; the Hero_Envelope is the last block of the text column at y 664..953, below the buttons and past the fold (seal 740..907); the first headline line runs to x 860, into the Landing_Ghost's box. And, on any route: `FooterGap > 64` where no soil is drawn at the page bottom. Observed: 238 px at 1440×900 on `/`, `/demo`, `/demo/live`, `/seal`, `/how-it-is-sealed` and the persona page; 179 px at 390×844.

#### Acceptance Criteria

1. WHEN `/` shows at 900 px wide or wider, THE Landing_Ghost SHALL hold the Hero_Envelope in front of its body with the seal facing the reader, standing on the soil in the purple light at the inline end of the hero, with the eyebrow, headline, sentence and buttons at the inline start, as in `docs/readme-hero@2x.png`. AT every width, exactly one `[data-landing-seal]` SHALL be visible.
2. AT 1280×800 and 1440×900, THE Landing_Ghost's drawn box, the Hero_Envelope, its seal, the h1 and the primary button SHALL lie inside the First_Viewport, and no text line or control SHALL overlap the Landing_Ghost's drawn box, the Hero_Envelope or the soil strip.
3. BELOW 900 px, THE `/` page SHALL CONTINUE TO draw no Landing_Ghost and SHALL CONTINUE TO show the Hero_Envelope above the buttons.
4. WITH JavaScript off, THE first render of `/` SHALL show the same composition as with JavaScript, with the Landing_Ghost settled and no layout shift.
5. ON every route at 1440×900, 1280×800 and 390×844, THE Footer_Gap SHALL be at most 64 px. AT 360×640, the footer SHALL CONTINUE TO sit below all page content (issue #199), with no overlap.
6. THE Layout_Check SHALL make LS1 (Hero_Envelope inside the First_Viewport) a blocker at 1280×800 and 1440×900, and SHALL add rows HC1 (the Hero_Envelope's box lies inside the Landing_Ghost's body box, and the headline is clear of both) and FG1 (Footer_Gap at most 64 px), as blockers. With the unfixed `main` readings above, LS1, HC1 and FG1 SHALL fail. LG1 SHALL CONTINUE TO require the Landing_Ghost on `/` at 900 px and wider.
7. THE landing copy, its h1, the button set and order, the quiet "Seal a real letter" link, the orange accent only on the primary button and the wax, and the absence of a ghost on `/demo`, `/how-it-is-sealed`, Write, Press the seal, Wait and the receipts SHALL CONTINUE unchanged.

### Requirement 7: The Wait_Step has one heading (A5)

**User Story:** As a judge waiting 30 seconds, I want one heading on the screen, so that the page reads as one step.

Bug condition: `S.step = "wait" AND COUNT(S.visibleHeadings above the step content) > 1`. Observed: an h2 "Wait" at y 187 and an h1 "Seal your own letter" at y 240, with the h2 before the h1.

#### Acceptance Criteria

1. WHEN the Wait_Step shows, in any mode, THE Wait_Step SHALL show exactly one heading above its content: the h1 "Seal your own letter" (`LIVE_COPY.liveHeading`), carrying `data-step-heading` and `tabIndex={-1}`, and SHALL render no step-name h2.
2. WHEN the stepper moves to the Wait_Step, focus SHALL move to that h1.
3. THE Layout_Check SHALL add row WH1 on the Wait_Step at 1440×900 and 390×844, as a blocker: exactly one visible `h1`, no visible `h2` before the step content, and the active element after arrival is the h1. With the unfixed `main` reading, WH1 SHALL fail.
4. THE Write, Press the seal, Remember, Break the seal and Receipts steps of `/demo/live`, and every step of `/seal`, SHALL CONTINUE TO render their headings as today. The Step_Track SHALL CONTINUE TO name the step "Wait".

### Requirement 8: Receipt_Cards read cleanly (A6)

**User Story:** As a judge reading the receipts, I want each figure line, label and formula to sit where it belongs, so that I can read the record without untangling it.

Bug condition: on a Receipt_Card at a Checked_Width, any of: a Figure_Line's visual line ends with a separator " · "; the Provenance_Badge sits alone on a line after a separator; two Scale_Labels overlap or are closer than the minimum gap; a Scale_Label does not contain its own tick's x position; the reader's label pushes "At opening" to a lower row; the formula renders after the closed Source disclosure; the Number_Line reserves an empty label row. Observed at 1440×900 on Maya's receipts: Scale_Labels placed from a width of 280 px on a 492 px line (labels at 19.6, 200.8, 57.6 px while ticks sit at 82, 410, 99 px), a 7.1 px gap that reads "Then 3.65 USD per gallon" as one phrase, "At opening" a row below its neighbour at 390×844 when the remembered value is 3.80 and At opening 3.81, the formula at y 917 after Source at y 888, and 84.7 px of empty space below the lowest label.

#### Acceptance Criteria

1. THE Figure_Line SHALL keep the label, value and unit on one line, and SHALL lay out the period, region and Provenance_Badge so that no visual line ends with a separator and no separator is printed before a wrapped Provenance_Badge, at every Checked_Width.
2. THE Number_Line SHALL place its Scale_Labels with a pure function `layoutNumberLine` in `src/components/ceremony/figures/`, given the values, the scale bounds, the measured label widths and the current line width. It SHALL measure the line again whenever the line's own box changes size (a `ResizeObserver` on the line), not only on a window resize.
3. FOR every input of `layoutNumberLine` and every Checked_Width, no two Scale_Labels in one row SHALL be closer than 12 px, every Scale_Label SHALL contain its own tick's x position, and every Scale_Label SHALL lie inside the line. Labels that cannot share a row SHALL be separated by rows, never by moving a label off its tick. A tick that reaches a deeper row SHALL be drawn behind any label above it, never over label text.
4. THE Scale_Labels SHALL be placed in this order: "Then" on the top row; "At opening" on the top row when it fits there beside "Then", otherwise on the next row; the reader's label last, on the shallowest row where it fits. The reader's label SHALL never move "Then" or "At opening" to a lower row.
5. THE Number_Line's height SHALL be set from the deepest row used, with no empty label row reserved.
6. THE formula line SHALL render after the change line and before the Source disclosure, outside it, with its "Check this figure at the source" links.
7. THE Layout_Check SHALL add row RF1 on the persona and live receipts at 1440×900 and 390×844, as a blocker: no Figure_Line visual line ends with " · ", no two Scale_Labels closer than 12 px, each label contains its tick, the formula line precedes the Source `details` element, and the space below the lowest label is under 16 px. With the unfixed `main` readings above, RF1 SHALL fail.
8. EVERY figure SHALL CONTINUE TO show its value, unit, region, period, source (one tap away, in Source), the retrieval date in the Provenance_Badge, the change with both periods, and the formula with links to each input (`data-integrity.md`). Rounding SHALL CONTINUE TO happen only at display time. Up and down SHALL CONTINUE TO look the same, and the orange accent SHALL CONTINUE TO mark only the reader's own answer (`neutrality.md`, `tone.md`).

### Requirement 9: Each lost-key warning is said once on a screen (A7)

**User Story:** As a judge sealing with the simulated passkey, I want each warning said once, so that I read it instead of skipping a repeated block.

Bug condition: on one screen, the same warning sentence or the same fact is shown more than once. Observed on Press the seal with Simulated_Mode ticked: "A lost key means a lost letter. Revenant cannot recover it." twice (`warningSimulated` and `simulatedBackupRequired`), and "after you leave or reload this tab, only the backup key opens the letter" three times (`warningSimulated`, `simulatedBackupRequired`, `simulatedNotice`).

#### Acceptance Criteria

1. WHILE the Press the seal step shows with Simulated_Mode on, THE step SHALL show each of these facts exactly once: the backup key is required with a simulated passkey; the passkey is simulated in this tab and nothing is saved on the device; after leaving or reloading the tab only the backup key opens the letter; a lost key means a lost letter and Revenant cannot recover it.
2. `LIVE_COPY.warningSimulated` SHALL stay byte-equal and stay in `[data-warning-text]`. `LIVE_COPY.simulatedBackupRequired` SHALL read "The backup key is required with a simulated passkey." `LIVE_COPY.simulatedNotice` SHALL read "The passkey is simulated in this tab. No passkey is made on this device or saved in a passkey manager."
3. A test SHALL render the Press the seal step with Simulated_Mode on at every seal-form state and SHALL count each fact's sentence once in the markup.
4. ON every other screen (passkey mode, the Backup_Fallback screen, the Wait_Step, the Keep_Step), each warning SHALL CONTINUE TO show as today. `LIVE_COPY.fallbackWarning` and `LIVE_COPY.simulatedKeyReminder` SHALL stay byte-equal. No warning that could cost the user their letter SHALL be removed or softened (`tone.md`, "Locking").

### Requirement 10: One client cannot use up the live demo (B1)

**User Story:** As a judge, I want the live demo to work when I arrive, so that one other visitor cannot have used it up for everyone.

#### Acceptance Criteria

1. THE prepare and seal routes for live demo letters (`/api/letters/demo/prepare`, `/api/letters/demo/seal`) and for real letters (`/api/letters/prepare`, `/api/letters/seal`) SHALL check a Client_Limit for the request's Client_Key before any database work. A request with no `X-Forwarded-For` and no `X-Real-IP` header can only come from inside the cluster or a local run, and SHALL NOT be limited.
2. THE Client_Limits SHALL be: prepare, demo and real together, 20 per 10 minutes; demo seal, 10 per 10 minutes and 50 per 24 hours; real seal, 5 per hour and 10 per 24 hours. Only allowed requests SHALL count.
3. IF a Client_Limit is reached, THEN THE route SHALL answer the Limited_Response and SHALL write nothing to the database.
4. THE global caps `DRAFT_CAP` (1,000) and `LIVE_SEAL_CAP` (500 per 24 hours) SHALL CONTINUE TO apply unchanged, after the Client_Limit.
5. THE limiter SHALL keep its counts in the memory of the one app process, SHALL need no schema change, and SHALL hold at most 50,000 Client_Keys, dropping the least recently seen key first.
6. THE limiter SHALL log nothing, and SHALL never log, store or return a Client_Key, a request body or any key material.
7. THE browser SHALL show the existing calm "busy" state for a Limited_Response, with no client change.

### Requirement 11: Opening records are bounded (B2)

**User Story:** As the owner, I want the append-only openings table to stay small, so that the 5 Gi volume cannot fill before judging ends.

#### Acceptance Criteria

1. `POST /api/openings` SHALL check, before any database write, a Client_Limit of 30 requests per 10 minutes and 2 MiB of ciphertext per 24 hours for the Client_Key (when the request has one), and, for every request, a Letter_Limit for the letter: 8 MiB of ciphertext per 24 hours for a persona letter, and 10 records per hour and 1 MiB per 24 hours for any other letter.
2. IF any of these is reached, THEN THE route SHALL answer the Limited_Response and SHALL write nothing.
3. THE route SHALL count only records it stored. A request rejected for any other reason (400, 403, 404, 413) SHALL NOT count.
4. THE opening flow SHALL show its existing calm error state ("Your answers could not be recorded. Nothing has been revealed yet. Try again when you're ready.") for a Limited_Response, keep the reader's answers, and reveal nothing, with no client change.
5. THE route SHALL CONTINUE TO answer every other response as `route.test.ts` and `leak.test.ts` pin it.

### Requirement 12: The Journey_Check seals and opens a letter on Production (B3)

**User Story:** As the owner, I want to know within six hours if a judge can no longer seal and open a letter on Production, so that I can fix it during judging.

#### Acceptance Criteria

1. THE Journey_Check SHALL add check J11: on Production at 1440×900, seal a short letter on `/demo/live` with Simulated_Mode, read the backup key from the Backup_Key_Card, wait for the 30-second lock, open `/l/<id>` in a fresh browser context with the backup key, answer each Remember question, and reach the receipts (`[data-receipts]`).
2. J11 SHALL fail with the step reached and the reason when any step does not complete within its time limit, and SHALL print one result line in the Journey_Check format.
3. THE Journey_Check SHALL add check J12, the same walk with "Seal with a backup key instead" in place of Simulated_Mode. J12 SHALL run only when named in `--require` and SHALL not be in the scheduled list.
4. ONE J11 run SHALL make one prepare, one seal and one opening request from one Client_Key, inside the limits of Requirements 10 and 11.
5. J11 SHALL write the backup key nowhere: not to its output, a screenshot name, a log line or the issue it opens.
6. THE scheduled workflow SHALL run J11 every six hours (an Owner_Step).

### Requirement 13: Every task checkbox is true (C1)

**User Story:** As a judge reading the specs, I want every ticked box to mean the work was done, so that I can trust the evidence of how Kiro was used.

#### Acceptance Criteria

1. EVERY indented sub-item under a ticked task in specs 12 to 20 SHALL be ticked only if the merged pull request (or a later one, named) did it, and otherwise SHALL keep its open box with "**Not done:**" and the reason (an Owner_Step).
2. THE open top-level tasks (15 task 16, 16 tasks 16 and 17) and the parked tasks in `08-judge-polish/later-tasks.md` SHALL each be ticked with where the work landed or carry "**Not done:**" with the reason.
3. WHEN spec-sync ticks a task whose issue closed as completed, IT SHALL also tick the task's indented sub-items, except a sub-item that says "**Not done:**".

### Requirement 14: Every property test carries its tag (C2)

**User Story:** As a judge checking property-based testing, I want each property test to name the spec property it checks, so that I can trace it.

#### Acceptance Criteria

1. EVERY `src/**/*.property.test.ts(x)` file SHALL carry at least one Property_Tag whose spec folder exists and whose `Property N: <title>` matches a property in that spec's `design.md` "Correctness Properties", for each property it checks, or SHALL be on a named exemption list in the scan of criterion 4 with its reason (for example, added for a bug issue whose spec has no matching design property).
2. EVERY other test file that uses `fc.assert` and implements a numbered design property SHALL carry that property's Property_Tag.
3. `src/components/ceremony/timings.property.test.ts`, which does not use fast-check, SHALL be renamed to `timings.test.ts` with its tests unchanged.
4. A test SHALL scan the repository and fail when a file of criterion 1 has no valid Property_Tag.
5. NO test body, assertion or `numRuns` value SHALL change; only comments and the one rename.

### Requirement 15: The write-up and README claims are true (C3)

**User Story:** As a judge reading the write-up, I want every number and claim to hold at the submitted commit, so that the Kiro evidence is exact.

#### Acceptance Criteria

1. `docs/kiro-writeup.md` SHALL say that spec 17 is a bugfix spec (`bugfix.md`, `design.md`, `tasks.md`) and every other spec has requirements, a design and tasks; SHALL describe spec 21; SHALL state the result of the Last_Walk as the result of spec 21 in place of the spec 20 result; and SHALL give every number with the command that recounts it at the final commit, with that commit's SHA (an Owner_Step, after Requirement 20).
2. THE README "Built with Kiro" table and "Who wrote what" SHALL give the same numbers as the write-up at the same commit, each with its command.
3. NO document in the repository SHALL claim that every property test is tagged, that every task box is ticked, or that each task became exactly one issue and one pull request, unless it is true at the final commit.

### Requirement 16: A clone runs locally (C4)

**User Story:** As a judge who clones the repository, I want the README steps to give working persona pages and a working `/demo/live`, so that I can try it on my own machine.

#### Acceptance Criteria

1. THE README local run SHALL list, in order: start a Postgres (a `docker run` line), export the variables of `.env` to the shell, `npm run db:migrate`, `npm run build && npm run seal-personas`, and start the app with `RP_ID=localhost` and `APP_ORIGIN=http://localhost:3000` (and `REAL_SEALING=on` for `/seal`).
2. THE steps SHALL be run as written on a clean checkout with a fresh database, and the task SHALL record that `/demo/personas/us-maya` reaches its first question and `/demo/live` reaches Press the seal.

### Requirement 17: Stale records are removed or brought up to date (C5)

**User Story:** As a judge browsing the repository, I want no stale plan, pending review or local machine path, so that what I read is current.

#### Acceptance Criteria

1. `docs/writeup-gaps.md` and `docs/video-script.md` SHALL be removed, with every test that reads them updated in the same task.
2. `src/components/live/owner-check.md`, `src/components/live/owner-check-pr.md` and `src/components/live/owner-check-shots/` SHALL be removed.
3. EACH `content/personas/letters/*-copy-test.md` SHALL record the copy test of `neutrality.md` applied to the current persona text, with each row's result, who applied it and the date, SHALL name no real person, and SHALL describe no opening event or date that spec 18 replaced. Persona letter text SHALL NOT change.
4. `tools/qa/part-d-walk-record.txt` and `tools/qa/patches/spec-12-tasks.evidence.md` SHALL contain no local absolute path (`/home/`), with the rest of each record unchanged.

### Requirement 18: No dead code or stale comment (C6)

**User Story:** As a judge reading the code, I want no module that nothing uses and no comment that says something false.

#### Acceptance Criteria

1. `src/components/reveal/Fingerprint.tsx`, `AuthorTestimony.tsx`, `RememberedAnswers.tsx` and `StagePanel.tsx`, and `src/lib/figures/merge.ts`, SHALL be removed with their own tests and the CSS rules only they use, and every other test that reads or imports them SHALL be updated so it still checks what remains.
2. THE comments in `vitest.config.ts` (the `jsx: "preserve"` note), `.gitignore` (the bundle paths under `scripts/`) and `src/app/api/figures/respond.ts` (the `readStore` "missing DATABASE_URL is a 500" note) SHALL say what the code does today.
3. NO behaviour SHALL change: the build output of every route SHALL be the same apart from the removed modules.

### Requirement 19: The IDE hooks load and fire (C7)

**User Story:** As a judge checking Kiro hooks, I want the four hooks in `.kiro/hooks` to be in the format Kiro reads and to have run, so that the claim is true.

#### Acceptance Criteria

1. EACH file in `.kiro/hooks/` SHALL follow the Kiro v1 hook schema (`version`, `hooks[]` with `name`, `trigger`, `matcher`, `action`, and `timeout` on the hook), an Owner_Step.
2. THE owner SHALL confirm that each hook loads and fires on a file save, and SHALL record one run of each in the write-up.

### Requirement 20: The last walk has zero blockers (D)

**User Story:** As the owner, I want one walk of everything a judge can do, on Production, after everything is merged and deployed, so that I submit knowing it works.

#### Acceptance Criteria

1. THE Last_Walk SHALL run on Production after every other task of this spec is merged and Production runs the merged `main` (an Owner_Step deploys it first), and SHALL record the commit SHA and image Production runs.
2. THE Last_Walk SHALL follow the README "Quick walk-through for judges" exactly as written, on Maya, Tomás and Priya, at 1440×900 and 390×844, with a screenshot of every step.
3. THE Last_Walk SHALL run `/demo/live` with Simulated_Mode and with "Seal with a backup key instead", each through to the receipts, then open each letter again from its link with the backup key.
4. THE Last_Walk SHALL run `/seal` through the Keep_Step, sealing one real letter with the backup key only.
5. THE Last_Walk SHALL repeat criteria 2 and 3 at 1440×900 with `prefers-reduced-motion: reduce`, and SHALL load `/` with JavaScript off and record its first render.
6. THE Last_Walk SHALL run the Layout_Check against Production at 1440×900 and 390×844 and the Journey_Check with every check, including J11 and J12.
7. THE Last_Walk SHALL report zero Blockers. IF it finds a Blocker, THEN the owner SHALL add a fix task to this spec for it and a new Last_Walk task after the fix, and the spec SHALL NOT be done until a Last_Walk reports zero Blockers.
8. THE Last_Walk SHALL write its report, with every step, size, result and screenshot name, to `tools/qa/last-walk-record.md`, and the owner SHALL copy its result into the write-up as the result of spec 21.
9. THE Last_Walk SHALL record no backup key, letter text or answer in its report, its screenshots' names or its commit messages.
