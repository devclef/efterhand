# The Efterhand agent loop

Efterhand is built by role agents run by [Kiro Crew](https://kiro.dev/docs/crew.md). The loop is [oompah](https://github.com/devclef/oompah): one dispatcher, installed on each Crew, that works every project named in the owner's `routing.json`. This page covers what is specific to this repository. How tickets are routed, retried and merged, and how a Crew is set up, is in oompah's README.

## Where the work comes from

The refactor from Revenant to Efterhand is tracked in issue 3. Its tickets were written by hand as issues in the shape of `.github/ISSUE_TEMPLATE/agent-task.md`, not generated from a spec: this repository has no `spec-author` role and no spec-sync workflow. Folders 00 to 21 under `.kiro/specs/` are the record of how Revenant was built, and every task in them is ticked.

`.kiro/specs/22-one-of-a-kind/` is the current spec, for the long-term look and flow. Its `tasks.md` lists the issues, which were also written by hand. They all depend on the issue for the pull request that added the spec, so the loop starts on them when it merges.

`.kiro/specs/23-in-hindsight/` replaces the Home of spec 22. Its three issues work the same way and wait for issue 168.

## Pieces

| Piece | Where | Job |
|---|---|---|
| Specs | `.kiro/specs/NN-name/` | Requirements, design and tasks. 00 to 21 are history, 22 is current, 23 replaces its Home. |
| Role agents | `.kiro/agents/*.json`, prompts in `.kiro/agents/prompts/` | `platform-dev`, `frontend-dev`, `data-dev`, `crypto-dev`, `qa`. Generated from `.github/agents.json` and the prompts by oompah's `tools/project.py agents`. |
| Ownership | `.github/agents.json` | Which paths each role may change, the shell commands roles may run, and extra owner-only paths. Used by agents, CI and the dispatcher. |
| Check script | `scripts/check.sh` | One command for "is this OK?". Used by agents, Task Runner and CI. |
| Dispatcher | `oompah_dispatch.py` in `devclef/oompah` | Crew script cron. Claims issues, starts Task Runner runs, opens PRs, runs QA, merges. The only holder of the GitHub token. Nothing of it lives in this repository. |
| CI | `.github/workflows/` | `ci` (required `ci-gate`), `pr-policy` (required `policy`; runs oompah's `tools/pr_policy.py`, at a pinned commit, against `.github/agents.json` from the PR's base), `build` (image to GHCR). `journey-check`, `freshness-check` and `keepalive` are scheduled, and their jobs run only when the repository variable `PRODUCTION_URL` is set. |

## Flow

```
issue: status:ready + agent:<role>, dependencies closed
  └─ dispatcher claims it: assigns, status:in-progress, starts Task Runner as <role>
       └─ run finishes: dispatcher pushes agent/<role>/issue-N, opens PR "Closes #N", label needs-qa
            └─ ci-gate green → dispatcher starts Task Runner as qa on the PR head
                 ├─ pass → status:qa-passed → dispatcher squash-merges when ci-gate is green,
                 │         then closes issue #N as completed and drops its status label
                 └─ fail (or CI failed) → status:changes-requested → fix run as <role> → back to needs-qa
                      (after 3 fix runs that committed: status:blocked, needs a human)
```

One Task Runner run at a time, across dev, fix and QA. A dev or fix run holds its issue in `status:in-progress`, and a QA run holds its PR in `status:qa-running`. The dispatcher also counts the runs Task Runner reports as still going, and uses the larger count. While any run is in flight, it starts nothing else, and a start that fails stops the tick. `harnesses.<name>.max_runs` in `routing.json` is the cap on that total for a Crew. Keep it at 1: runs share one Crew gateway process, and when several ran at once, commands from one run executed in another run's workspace.

## After changing roles or prompts

From a checkout of oompah, run `python3 tools/project.py agents <this folder>` and commit the rewritten `.kiro/agents/*.json`. Then run `install-agents` on each Crew (see oompah's README).

## Hooks

IDE hooks in `.kiro/hooks/*.json` run when a file is saved in the Kiro IDE. The role agents have no stop hooks: `tools/hooks/tone-check.mjs` is kept and can be run by hand (`node tools/hooks/tone-check.mjs --role frontend-dev`), but no agent file starts it. Paths are checked by the `policy` check on the PR.

## Layout check

Spec 07 layout checks run as one script, not by hand. It is `tools/qa/layout-check.mjs`, started with `npm run layout-check -- --url http://localhost:<port>` against a running app with its migrations run, the figures fetched (`npm run fetch-figures`) and `REAL_SEALING=on RP_ID=localhost APP_ORIGIN=http://localhost:<port>` set, so `/seal` shows the sealing flow. Without them the sealing rows fail or are notes and the summary prints a `Setup:` line saying so. The layout gate and the baseline build set these on the QA server they start. Add `--seed-letters`, with `DATABASE_URL` naming the app's own throwaway database, for the opening walks: the check then seals fresh fake QA letters (`tools/qa/qa-letters.mjs`) into the real `letters` table. The helper refuses a database whose name has no `test` or `qa`. Without the flag every opening row is a note and `Setup:` says so.
Spec 17 adds `tools/qa/layout-gate.mjs`, which runs the layout-check blockers against a built app. `scripts/check.sh` runs it as the step "layout-check (blockers)" when `CI` or `LAYOUT_CHECK=1` is set, so `ci-gate` fails on a blocker. It is skipped without those, and until the gate script exists.

- **What it walks:** the landing page, QA letters on `/l/<id>` (still sealed, unlock with the backup key, Remember, the break and the receipts, with figures and without), `/seal` (Write, Press the seal and Keep, sealed with a Chrome DevTools virtual passkey that supports PRF or with the backup key only; each sealing walk sends its own TEST-NET-2 `X-Forwarded-For`, so the per-client seal limit doesn't stop the run), the `/l/<id>` page of an unknown id, and the fixed-size row sets of specs 13 to 16. Stages the build doesn't have yet are notes, not failures.
- **Sizes:** the walk runs at 1366×800, 1280×800, 360×640, 390×844 and 2560×1440 by default. `--all-sizes` runs the nine sizes in `ALL_SIZES`; `--sizes` picks others. The row sets have their own fixed sizes (1440×900, 390×844, 360×640, 1055×900 and 1056×900). `--only-sizes a,b` limits every section, the walk included, to those sizes.
- **Stage groups:** `--stages landing,seal,opening,letter-page,letters,how` limits the run to those parts of the site (see `STAGE_GROUPS` in `tools/qa/layout-scope.mjs`). `letters` is `/letters` and `/open`, `how` is `/how-it-is-sealed`. A page of these two that answers 404 or has no `data-screen` root is not built yet: it gives one note and no BLOCKER. Without `--stages` every group runs. The old groups `demo`, `persona` and `live` are refused with a message naming these.
- **Dev run:** frontend-dev runs one desktop and one phone, with the groups its ticket changes: `--baseline main --quiet --only-sizes 1280x800,1440x900,390x844 --stages <groups>`. That is a few minutes. QA and the CI gate run the full matrix.
- **Baseline:** `--baseline main` marks each BLOCKER `(new)` or `(already on main)`, and the exit code and the `Result:` line count new blockers only. A blocker's identity is its check ID, row name, size, letter (the QA letter key, stored in the row's `persona` field) and stage. Main's result comes from `tools/qa/layout-baseline.mjs` (`npm run layout-baseline`), which keeps one file per distinct main content in `~/kiro/efterhand-crew/layout-baseline/<key>.json`. The key is a hash of the commit's tree without the paths that cannot reach the built app (`isExcluded` in the script: `.kiro/`, `.github/`, `deploy/`, `docs/` except `.ts`/`.tsx`, `tools/agents|dispatcher|hooks`, `scripts/check.sh`), not the commit id, so a commit that changes only those paths reuses the file. The JSON and the log name the commit the rows were built from, and `--status` prints the key and the commit. On a miss the caller starts the build as its own detached process and waits for the file, printing a progress line with the build stage every 30 s; the build extracts the merge-base of `HEAD` and `origin/main` with `git archive`, runs `npm ci` (only when the lockfile changed) and `npm run build`, starts a throwaway Postgres (database `efterhand_qa`) and the app with `RP_ID=localhost`, runs the full check with this checkout's script and `--seed-letters`, and caches the result. A first run after main changes takes several minutes. If the caller is killed or the shell tool cuts it off, the build carries on; call the same command again and it resumes the wait. One build at a time, and a second caller waits for it instead of starting another. The builder records the app's process group and the container name in `.lock/`; whoever takes over a stale lock stops that group, removes the container and deletes `*.json.tmp-<pid>` files of dead pids first. When the check script itself differs from main's (a branch that edits `tools/qa`), the file is `<key>-script-<hash>.json`. `--save-blockers <file>` and `--baseline <file>` do the same by hand. `npm run layout-baseline -- --status` says whether the current base is cached.
- **Speed:** sections run four at a time in one browser (`--jobs`, `--jobs 1` for one at a time); the output keeps the section order. A row looks for an element for 2 s before it reports "not on this build", instead of waiting out Playwright's 30 s action timeout.
- **Output:** every line goes to `<shots>/layout-check.log`. `--quiet` prints only BLOCKER lines, "could not run" notes and the summary. The log also ends with each section's run time.
- **Blockers (fail the run, exit 1):** text or a control on the Ghost body or the Soil strip, unless it sits on an opaque paper card, which is drawn over the Ghost and reads fine; the main button of intact or the landing not fully in view at 1280×800; a main button that can't be reached, because another element covers its centre; a flow that stops, meaning a control is there and does nothing; a judgement word, an exclamation mark or red or green text in UI copy outside the sealed letter text; and every row a ticket's `--require` names.
- **Polish (does not fail):** everything else: 1 px drift, margins, the Top_Bar height, dust height, date wrapping, a sideways Ghost move, a main button below the fold (it must still be reachable), and paper cards over the Soil.
- **Exit codes:** 0 when there is no (new) blocker, 1 when there is at least one, 2 when the check can't start (bad arguments, the app does not answer, or no Chromium), 3 when the run did not finish (stopped by a signal, or the browser closed twice in one section).
- **Browser:** `playwright-core` (pinned to `1.64.0-alpha-1790635538000`, the Playwright MCP version) drives the Chromium at `$CHROMIUM_PATH` or `/usr/bin/chromium`. Screenshots go to `layout-check-shots/` (gitignored). Playwright's own SIGHUP and SIGTERM handlers closed the browser and left the script running, so a closed terminal or a timed-out shell call ended in "Target page, context or browser has been closed" and no summary. The script now ignores SIGHUP, stops cleanly on SIGTERM and SIGINT with a summary, and starts the browser again (and re-runs the section once) if it closes part-way.
- **Who runs it:** frontend-dev runs it on its own work before finishing, and QA runs it on every PR for spec 07 or later, and on any ticket the browser check applies to. `npm test` never starts a browser.

## QA browser check

`.kiro/agents/prompts/qa.md` describes a browser walk through the Playwright MCP server. The generated agent files do not start that server, so QA treats the browser as unavailable (one minor finding, never a blocker) and reviews the code. The layout check above does not need it.

## When something goes wrong

- **status:blocked:** read the issue and PR comments, then the run in the Crew dashboard Tasks page. Fix the ticket or the code, remove `status:blocked`, and set the right status label.
- **A stuck `status:in-progress` or `status:qa-running` label, or a run Task Runner still reports:** it holds the whole queue, because only one Task Runner run is allowed at a time. Check the run in the Crew dashboard. Then set the item to `status:blocked` or fix its label, or cancel the run.
- **Re-run QA:** remove `status:qa-passed` or `status:changes-requested` and add `needs-qa`.
- **Pause this project:** set `"enabled": false` for it in `routing.json`.
