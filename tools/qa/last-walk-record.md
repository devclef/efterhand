# Last walk on Production (issue #727)

**Status: PARTIAL.** The walk ran against https://revenant.devclef.se on 2026-12-03. Several checks failed and one check (J13) did not produce a letter id. Results below come from the saved run output. Nothing is written from memory.

Never record a passkey, a backup key, letter text or an answer in this file. Record only the ids, sizes, motion settings, results and screenshot names.

## Production build

- Source: `GET https://revenant.devclef.se/api/health`, read 2026-12-03T15:19:31Z (UTC)
- Commit SHA of the code that was walked: `63e4f7abbeae3f1d571dae5c6a854b5299578303`
- Version reported by `/api/health`: `ok` status, version `63e4f7abbeae3f1d571dae5c6a854b5299578303`
- Image: not returned by `/api/health` (the endpoint returns only `status` and `version`). The image is `ghcr.io/devclef/revenant`; its tag is not recorded here.

## Run header

- Origin: https://revenant.devclef.se
- Runs (UTC, start times as printed by each run):
  1. Journey_Check, first pass, 15:20:06. Killed at J9 390x844 when the browser closed; no exit code. Results up to that point are below.
  2. Journey_Check, rerun of the unfinished checks, 15:24:26. Exit 1.
  3. Layout_Check, 1440x900 and 390x844, stages `landing,demo,persona`, about 15:33. Exit 1.
  4. Journey_Check sweep with `--no-js-shot`, `--require J5,J6,J7,J8`, about 15:31. Exit 1.
  5. Layout_Check, 1440x900 and 390x844, stages `live`, about 15:39. Exit 1.
  6. Journey_Check, reduced motion, `--require J11,J12,J14 --reduced-motion`, about 15:42. Exit 1.
  7. Journey_Check, `--require J13` alone, about 15:50. Exit 1.
- Commands (exact flags used):
  - `node tools/qa/journey-check.mjs --url https://revenant.devclef.se --no-issue --reveal --require J1,J2,J3,J4,J5,J6,J7,J8,J9,J10,J11,J12,J13,J14,Q1.2`
  - `node tools/qa/journey-check.mjs --url https://revenant.devclef.se --no-issue --require J9,J11,J12,J13,J14`
  - `npm run layout-check -- --url https://revenant.devclef.se --sizes 1440x900,390x844 --stages landing,demo,persona`
  - `node tools/qa/journey-check.mjs --url https://revenant.devclef.se --no-issue --require J5,J6,J7,J8 --no-js-shot`
  - `npm run layout-check -- --url https://revenant.devclef.se --sizes 1440x900,390x844 --stages live`
  - `node tools/qa/journey-check.mjs --url https://revenant.devclef.se --no-issue --require J11,J12,J14 --reduced-motion`
  - `node tools/qa/journey-check.mjs --url https://revenant.devclef.se --no-issue --require J13`
- Journey_Check runs with `--no-issue`, so no GitHub issue was opened or changed.
- Screenshots: outside the repository, in the OS temp folder of the walk (`revenant-journey-check`) and in `/tmp/revenant-layout-shots` and `/tmp/revenant-layout-shots-live`.

## Client_Limits pacing

The script does not pace requests, so the walk was sequenced by hand. Client_Limits, as the script states them: 10 seals per 10 minutes and 50 per 24 hours (letter requests, prepare and seal together); 30 openings per 10 minutes.

- Run 2 letter requests: J11 2, J12 2, J13 2. These fell in one 10-minute window.
- Run 2 openings: J11 1, J12 1, J14 1 per walk (6 walks; 3 with no opening recorded).
- The layout live stage posted an unknown number of letter requests. The seal flow timed out at the "setting press" step at both sizes, so it sealed no letter in its last step, and its earlier requests were not counted.
- Reduced-motion run: J11 2 letter requests, J12 2 letter requests. These fell after a wait of more than 10 minutes from the run 2 seals.
- J13 rerun: 2 letter requests, after the reduced-motion seals.
- Before run 2 the seal window was clear: no walk sealed in the 10 minutes before 15:24 UTC.
- Limited_Response: none appeared in the saved run output. No re-run was made for one.
- First pass: J2 made 2 openings (one per persona). The run was cut before its TALLY line.
- Total letter requests in the window of this walk: about 12 across runs 2, 5 and 6 and 7, with the live layout attempt not counted. The 24-hour limit may have been used by earlier runs today. This record does not verify that.

## Letter sealed by J13

- Real letter id sealed by J13: **unknown**. The walk's J13 step reached "Seal with a backup key instead" and submitted the seal (two letter requests recorded in each of the two J13 runs). The Keep step (`data-live-step="sealed"`) did not appear within 10 s in either run, so the walk did not read a letter id.
- The Letter_Card link is therefore not recorded. The letter exists on Production only if the seal request succeeded, and this run did not confirm that.

## Blocker count

- Total: 14 Blocker entries. The count is not zero, so the walk is not clear.
- Journey_Check: 12 entries (Blockers 1 to 12). Blockers 1 to 4 come from the J6 phone checks, 5 and 6 from the J9 seal step, 7 and 8 from the J11 and J12 reduced-motion runs, 9 from J13, and 10 to 12 from the J14 walks. The six J14 walks (three personas at two sizes) map to these three entries: 10 covers us-maya and eu-tomas at 1440x900, 11 covers the same two personas at 390x844, and 12 covers us-priya at both sizes. The reduced-motion J14 pass failed the same six walks, so it adds no new entries.
- Layout_Check: 2 entries (Blockers 13 and 14). Blocker 13 holds 191 BLOCKER lines and Blocker 14 holds 1, grouped by check ID.
- Items marked "main?" were not compared with main's baseline in this run, so this record does not say whether they are new.

### Blocker list for the owner

Each item names the check and the saved line. Items marked "main?" were not compared with main's baseline in this run.

1. **J6 `/` 390x844 PH2**: 6 blocks, worst gap 112 px below y=562 px, limit 64 px. (pass 1 and the no-shot sweep)
2. **J6 `/demo/personas/us-maya` close 390x844 PH7**: "Show the fingerprint" is 358x29 px, limit 44x44 px. (pass 1)
3. **J6 `/demo/personas/eu-tomas` close 390x844 PH6**: page length 3897 px, limit 3688 px. (pass 1)
4. **J6 `/demo/personas/eu-tomas` close 390x844 PH7**: same "Show the fingerprint" target. (pass 1)
5. **J9 `/demo/live` 1440x900 seal**: the walk stays on step "write" and does not reach step "seal". (pass 1 and pass 2)
6. **J9 `/demo/live` 390x844 seal**: same, on step "write". (pass 2; pass 1 was cut)
7. **J11 `/demo/live` 1440x900 reduced motion**: stopped at the wait step, no countdown within 60 s. (reduced-motion run)
8. **J12 `/demo/live` 1440x900 reduced motion**: stopped at the wait step, no countdown within 60 s. (reduced-motion run)
9. **J13 `/seal` 1440x900**: no Keep step within 10 s after the backup-key seal. (pass 2 and the J13 rerun)
10. **J14 `/demo/personas/us-maya`, `eu-tomas` 1440x900**: the walk repeats "Try to tamper with it" and never reaches "Show the fingerprint". (pass 2 and reduced motion)
11. **J14 `/demo/personas/us-maya`, `eu-tomas` 390x844**: a click times out on the marks or letter step. (pass 2 and reduced motion)
12. **J14 `/demo/personas/us-priya` 1440x900 and 390x844**: no letter stage is reached; no opening request recorded (`openings=0`). (pass 2 and reduced motion)
13. **Layout_Check landing/demo/persona**, 1440x900 and 390x844: 191 BLOCKER lines. By ID: GO1 175 (text overlaps Soil or Ghost, for example "3.45 USD per gallon" overlapping the Soil strip by 166 px wide at 1440x900 marks), CT1 7 (for example "Open the demo letters" contrast 2.36:1 at 390x844 scene), CW1 4 (content column 278 px at 390x844 recall, want 342 px), LC1 2, FR1 2, H1.6 1 (hero 504 px, the known baseline item). main?: not compared.
14. **Layout_Check live**, 1440x900 and 390x844: one CW1 blocker. The live seal-to-receipts walk did not run ("setting press" timeout). Main?: not compared.

Re-runs (not Blockers): none. No Limited_Response appeared.

## Steps

Each step lists its route, its sizes, its motion setting, its result and the name of its screenshot. Results are copied from the run output.

### J1 figures-api

- Route: `/api/figures`
- Size: not applicable
- Motion: not applicable
- Result: PASS, series=4, null=none
- Screenshot: not applicable

### J2 persona-reveal

- Route: `/demo/personas/us-maya` and `/demo/personas/eu-tomas`
- Size: 390x844 (close stage)
- Motion: no preference
- Result: PASS us-maya entries=2 withoutNowOrRetrieved=0; PASS eu-tomas entries=2 withoutNowOrRetrieved=0 (first pass)
- Screenshot: none saved by the check

### J3 live-picker

- Route: `/demo/live`
- Size: 1366x800
- Motion: no preference
- Result: PASS enabled=4
- Screenshot: none saved by the check

### J4 assets

- Route: `/icon.svg` and `/opengraph-image`
- Size: not applicable
- Motion: not applicable
- Result: PASS both, HTTP 200
- Screenshot: not applicable

### J5 scroll-width

- Route: `/`, `/demo`, `/demo/live`, `/how-it-is-sealed`, and the recall Stage of both persona pages
- Size: 2560x1440, 1366x800, 1280x800, 390x844, 360x640
- Motion: no preference
- Result: PASS at all five sizes (scrollWidth equal to clientWidth)
- Screenshot: none saved by the check

### J6 phone

- Route: `/`, both persona pages and `/demo/live`
- Size: 390x844 and 360x640
- Motion: no preference
- Result: FAIL at 390x844 on `/` (PH2) and on both persona close stages (PH7; eu-tomas PH6 also). Other PH checks PASS. See Blockers 1 to 4.
- Screenshot: none saved by the check

### J7 retired-phrases

- Route: every page opened by the walk
- Size: all sizes above
- Motion: not applicable
- Result: PASS, hits=none on every page
- Screenshot: not applicable

### J8 fonts

- Route: every page opened by the walk
- Size: all sizes above
- Motion: not applicable
- Result: PASS, sans loaded on every page; serif Ebgaramond on the persona letter stages
- Screenshot: not applicable

### J9 live-walk

- Route: `/demo/live`, the Write step and the Press the seal step
- Size: 1440x900 and 390x844
- Motion: no preference
- Result: write step PASS at both sizes; seal step FAIL at both sizes (stays on "write"). See Blockers 5 and 6.
- Screenshot: none saved by the check

### J10 persona-hash

- Route: `/api/letters/<letter_id>` for us-maya, eu-tomas and us-priya
- Size: not applicable
- Motion: not applicable
- Result: PASS for all three, envelopeHash equal to envelope_hash in personas.json
- Screenshot: not applicable

### J11 last-walk (first pass)

- Route: `/demo/live`, then the letter link in a fresh context
- Size: 1440x900
- Motion: no preference
- Result: PASS, receipts shown; requests=71 letters=2 openings=1 (pass 2, 15:24 UTC)
- Screenshot: none saved by the check
- Backup-key reopen: done inside this walk, in a fresh context, with the backup key from the Backup_Key_Card. The walk printed no key.

### J12 last-walk backup key (first pass)

- Route: `/demo/live`, then the letter link in a fresh context
- Size: 1440x900
- Motion: no preference
- Result: PASS, receipts shown; requests=71 letters=2 openings=1 (pass 2)
- Screenshot: none saved by the check
- Backup-key reopen: done inside this walk, as for J11.

### J13 seal-real

- Route: `/seal`, then the Keep step
- Size: 1440x900
- Motion: no preference
- Result: FAIL in both runs (pass 2 and the J13 rerun): the Keep step did not appear within 10 s. Two letter requests each run.
- Screenshot: `J13-write-1440x900.png`, `J13-press-the-seal-1440x900.png` (in the walk's OS temp folder)
- Letter id: unknown. See "Letter sealed by J13".

### J14 readme-walk (first pass)

- Route: the README "Quick walk-through for judges", for us-maya, eu-tomas and us-priya
- Size: 1440x900 and 390x844
- Motion: no preference
- Result: FAIL for all six walks (pass 2). The 1440x900 walks for us-maya and eu-tomas repeat "Try to tamper with it" without reaching "Show the fingerprint". The 390x844 walks time out on a click. us-priya reaches no letter stage. See Blockers 10 to 12.
- Screenshot: `J14-us-maya-1440x900-01-recall.png` to `-05-close.png`, `J14-us-maya-390x844-01-recall.png` to `-03-seal.png`, `J14-eu-tomas-1440x900-01-recall.png` to `-05-close.png`, `J14-eu-tomas-390x844-01-recall.png` to `-03-seal.png`, `J14-us-priya-1440x900-01-recall.png` to `-04-close.png`

### Q1.2 landing-seal

- Route: `/`
- Size: not applicable (fetch only)
- Motion: not applicable
- Result: PASS, HTTP 200 and data-landing-seal in the server-rendered HTML
- Screenshot: not applicable

### Layout_Check (landing, demo, persona)

- Route: `/`, `/demo`, `/demo/live` and the persona pages
- Size: 1440x900 and 390x844
- Motion: no preference
- Result: FAIL, 191 blockers, 70 polish, 57 not reached (Blocker 13)
- Screenshot: `/tmp/revenant-layout-shots/layout-check.log` and shots in that folder

### Layout_Check (live)

- Route: `/demo/live` and the live seal flow
- Size: 1440x900 and 390x844
- Motion: no preference
- Result: FAIL, 1 blocker (CW1), 38 polish, 41 not reached. The live seal-to-receipts walk timed out at "setting press" at both sizes (Blocker 14).
- Screenshot: `/tmp/revenant-layout-shots-live`

### J11 last-walk (second pass, reduced motion)

- Route: `/demo/live`, then the letter link in a fresh context
- Size: 1440x900
- Motion: reduced motion
- Result: FAIL, stopped at the wait step (no countdown within 60 s). Two letter requests, no opening.
- Screenshot: none saved by the check
- Backup-key reopen: not reached.

### J12 last-walk backup key (second pass, reduced motion)

- Route: `/demo/live`, then the letter link in a fresh context
- Size: 1440x900
- Motion: reduced motion
- Result: FAIL, stopped at the wait step (no countdown within 60 s). Two letter requests, no opening.
- Screenshot: none saved by the check
- Backup-key reopen: not reached.

### J14 readme-walk (second pass, reduced motion)

- Route: the README "Quick walk-through for judges", for us-maya, eu-tomas and us-priya
- Size: 1440x900 and 390x844
- Motion: reduced motion
- Result: FAIL for all six walks, the same failures as the first J14 pass.
- Screenshot: as for the first J14 pass; the reduced-motion walks overwrote those file names in the walk's OS temp folder.

### No-js-shot sweep (J5, J6, J7, J8, `--no-js-shot`)

- Route: `/`, `/demo`, `/demo/live`, `/how-it-is-sealed`, persona recall stages
- Size: all sizes above
- Motion: no preference
- Result: 117 PASS, 1 FAIL (J6 `/` 390x844 PH2, the same as Blocker 1). The JavaScript-off screenshot was skipped, as the flag requests.
- Screenshot: none; the flag skips the JavaScript-off shot.

### JavaScript-off shot (first pass only)

- Route: `/` with JavaScript disabled
- Size: 1440x900
- Motion: no preference
- Result: note, screenshot saved from the server-rendered page
- Screenshot: `js-off-1440x900.png` (in the walk's OS temp folder)
