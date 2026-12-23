# Revenant

*The wax seal, resurrected. Memory drifts with time. A sealed letter doesn't.*

Revenant is a sealed letter for the future. You write what you believe now, seal it with a passkey, and open it on the date you chose. Before you read it, you write what you remember. Then the seal breaks and you see the record beside your memory.

Built for Kiroween 2026, Resurrection category.

## Watch the demo

**[Demo video on YouTube](https://youtu.be/v0uYAo7zcXg)**

## Try it

| Link | What it is | Needs |
|---|---|---|
| **[Persona letter: Maya (U.S.)](https://revenant.devclef.se/demo/personas/us-maya)** | Remember first, break the seal, see the receipts | Nothing. Start here |
| [Persona letter: Tomás (EU)](https://revenant.devclef.se/demo/personas/eu-tomas) | Fuel price receipts from the EU | Nothing |
| [Persona letter: Priya (U.S.)](https://revenant.devclef.se/demo/personas/us-priya) | A text-only letter with two questions | Nothing |
| [Seal your own letter (30-second demo)](https://revenant.devclef.se/demo/live) | Write, seal with your passkey, wait 30 seconds, open, remember first, break the seal | A passkey with PRF, or a backup key |
| [Seal a real letter](https://revenant.devclef.se/seal) | Same steps, then a Keep step. Opens at least 3 months later | A passkey with PRF, or a backup key |
| [How it is sealed](https://revenant.devclef.se/how-it-is-sealed) | The cryptography, in plain words | Nothing |

The 30-second demo is a rehearsal of a letter that would normally stay sealed for months. A computer that cannot use passkeys can tick "This computer can't use passkeys. Simulate the passkey in this tab." on the seal step. Nothing is saved on the device in that case, and the backup key is required.

### Quick walk-through for judges

1. Open [Maya's letter](https://revenant.devclef.se/demo/personas/us-maya). Answer the two questions from your own memory of the month she wrote in.
2. Press "Record my answers", then "Break the seal". Read the letter, then press "See the receipts".
3. At the end of the receipts, press "Try to tamper with it", then "Also fix the fingerprint".
4. Optional: seal your own letter at [/demo/live](https://revenant.devclef.se/demo/live).

<p align="center">
  <img src="docs/readme-hero@2x.png" alt="Revenant one-pager: the ghost holding the sealed envelope under a shaft of purple light, then the three steps Write and press the seal, Remember first, and Receipts, with U.S. regular gasoline at 3.05 USD per gallon in the week of 11 Nov 2024 and 3.81 in the week of 16 Nov 2026" width="800">
  <br><em>The one-pager. The gasoline figures are real U.S. EIA records (series EMM_EPMR_PTE_NUS_DPG, weeks of 11 Nov 2024 and 16 Nov 2026, USD per gallon). The question and the two answers are an example, not a sealed letter.</em>
</p>

## Why a wax seal

Since 1735 the French Académie des sciences has kept *plis cachetés*, sealed envelopes that prove what someone knew, and when. Even Pasteur used them.

In school we wrote letters to our future selves, and they were mailed back to us years later. Email and cloud drives took the letter digital and left the seal behind: a file can be edited, read by the operator, and opened any time.

## The wax seal, job by job

| The wax seal | Revenant |
|---|---|
| Wax that shows whether it was broken | A SHA-256 hash of the canonical envelope, checked at sealing and at opening, plus the AES-GCM tag |
| The folded paper that hides the page | AES-GCM encryption in your browser. The server only holds ciphertext |
| The signet ring that made it yours | **A passkey (WebAuthn PRF)**, pressed with fingerprint, face or PIN. No account, no password. An optional backup key card is the spare key |
| The archivist who won't open it early | A server time lock. The server releases its half of the key only when its own UTC clock reaches the opening date |

Passkey sealing works today at [`/demo/live`](https://revenant.devclef.se/demo/live) and [`/seal`](https://revenant.devclef.se/seal). PRF works with current iCloud Keychain, Google Password Manager and Windows Hello. Revenant checks PRF on your device when you seal, and uses the backup key when PRF isn't available.

## What no wax seal could do

A wax seal proves the letter wasn't changed. It can't stop you changing your memory of it.

So before the seal breaks, you remember first. You write what you think you answered, and it is stored, encrypted, before anything sealed is shown. Then you see what you remembered beside the answer you sealed. Revenant never says what the gap means.

## How it works

1. **Write.** Start from an occasion (the year ahead, work, family, a decision, or blank), or start blank. Each occasion offers a letter starter and one question in your own voice. Add up to three questions and answer each one as you write. Plain text, up to 5,000 characters. Fuel price receipts (U.S. or EU) are optional.
2. **Press the seal.** Pick an opening date. Hold the wax, or press the seal button under it, and seal with your passkey. You can also choose "Seal with a backup key instead" and skip the passkey. That letter opens only with its backup key. On `/demo/live`, a computer that cannot use passkeys can simulate one in the tab, and then the backup key is required. The questions and your answers to them are sealed with the letter, and you cannot change them afterwards.
3. **Keep.** A letter card with a QR link, a backup key card and an `.ics` file.
4. **Wait.** Scanning early shows "still sealed" and a countdown.
5. **Remember.** After the opening date, open the letter and unlock with your passkey or backup key. Revenant asks each question you wrote, and you write what you remember answering. What you remember is stored before anything sealed is shown.
6. **Receipts.** Break the seal. Each question with what you remembered beside the answer you sealed. The letter stays open, beside them on a wide screen and in its place on a phone. Then any figures, then and now. Revenant does not explain the difference.

<p align="center">
  <img src="docs/ceremony-break.png" alt="The Break the seal step of Maya's letter at 1440 by 900: the step track at Break the seal, a list headed You remembered, just now, an orange Break the seal button, and the ghost holding the envelope with the orange wax seal" width="800">
  <br><em>Maya's letter at the Break the seal step, before the seal is pressed. The two numbers under "You remembered, just now" are the demo's sample answers, kept as filled in. They stand for what a judge remembered, and they are not records.</em>
</p>

## What is built

- Passkey sealing and unlocking, all in the browser.
- The 30-second demo at `/demo/live`: six steps, a real passkey named "Revenant demo", or a simulated passkey that lives only in the tab.
- Real sealing at `/seal`: the same Write and Press the seal steps, then a Keep step. Real letters open at least 3 months after sealing.
- A seal button under the wax, and "Seal with a backup key instead" on the seal step, with no passkey prompt.
- Three fictional persona letters, openable with no passkey. Their figures are real historical records.
- The ceremony: soil, light, the ghost rising with the envelope, the seal breaking, and receipts with the letter kept open. The first render needs no JavaScript, and reduced motion turns the motion off.
- Letter card, backup key card and `.ics`, generated in the browser.
- EIA and EU Weekly Oil Bulletin adapters with full provenance, fetched daily by a CronJob.
- Database triggers that keep every sealed row exactly as it was sealed.
- Self-contained letters that open even if every data source disappears.

## Built with Kiro

I wrote the steering, the specs and the loop tooling. A crew of Kiro agents wrote the product through tickets. The detail is in [docs/kiro-writeup.md](docs/kiro-writeup.md).

Repository counts were taken with git at base commit `e109aca733634d0fd2577eefd6e5bcbf682380ff` on 3 December 2026. Counts from the GitHub API and the Crew hook log show the date they were counted.

Commands for the git counts (run from the repository root, with `B=e109aca733634d0fd2577eefd6e5bcbf682380ff`):

- 22 spec folders: `git ls-tree -d --name-only $B .kiro/specs/ | wc -l`
- 8 steering docs: `git ls-tree --name-only $B .kiro/steering/ | wc -l`
- 5 agents: `git ls-tree --name-only $B .kiro/agents/ | grep -c '\.json$'`
- 4 hooks: `git ls-tree --name-only $B .kiro/hooks/ | wc -l`
- 2 agents with Playwright MCP: `git show $B:.kiro/agents/<name>.json` for each agent file, then check which have a `playwright` entry under `mcpServers` (frontend-dev and qa)
- 86 property test files: `git ls-tree -r --name-only $B | grep -c '\.property\.test\.ts$'`
- 383 non-merge commits not ending in a PR number: `git log --no-merges --format=%s $B | grep -vcE '\(#[0-9]+\)$'`

| Kiro feature | What it did here | Where to look | Number |
|---|---|---|---|
| Specs | Requirements, design and tasks per feature. One task is one GitHub issue and one pull request | [`.kiro/specs/`](.kiro/specs/), [write-up §4](docs/kiro-writeup.md#4-spec-driven-development-compared-with-vibe-coding) | 22 spec folders (git, 3 December 2026) |
| Steering | Non-negotiables: data integrity, neutrality, tone, crypto and more. Six load always; crypto and deploy rules load only for their files | [`.kiro/steering/`](.kiro/steering/), [write-up §5](docs/kiro-writeup.md#5-steering) | 8 docs (git, 3 December 2026) |
| Custom agents | `platform-dev`, `crypto-dev`, `data-dev`, `frontend-dev`, each fenced to its own paths, and `qa`, which reviews every PR | [`.kiro/agents/`](.kiro/agents/), [write-up §2](docs/kiro-writeup.md#2-the-custom-agents) | 5 agents (git, 3 December 2026) |
| IDE hooks | On save: a tone check on copy, a ceremony-truth check, crypto tests, an agents check | [`.kiro/hooks/`](.kiro/hooks/), [write-up §3](docs/kiro-writeup.md#3-hooks) | 4 hooks (git, 3 December 2026) |
| Agent stop hooks | A path-scope check for every build agent, and a tone check for `frontend-dev`, before a run can finish | [`tools/hooks/`](tools/hooks/), [write-up §3](docs/kiro-writeup.md#3-hooks) | 35 out-of-scope edits and 5 tone slips caught, 31 Oct to 27 Nov 2026 (hook log) |
| MCP | Playwright MCP lets `qa` and `frontend-dev` click through each build and cite screenshots | [`.kiro/agents/qa.json`](.kiro/agents/qa.json), [write-up §6](docs/kiro-writeup.md#6-mcp) | 2 agents (git, 3 December 2026) |
| Property-based tests | fast-check properties for the adapters, the change formula, the sealed format and the ceremony | [write-up §7](docs/kiro-writeup.md#7-property-based-testing) | 86 files (git, 3 December 2026) |
| Kiro Crew loop | Claim an issue, build, open a PR, CI, QA, merge or retry. After three fix runs it hands the issue to me | [`docs/agent-loop.md`](docs/agent-loop.md), [write-up §1](docs/kiro-writeup.md#1-kiro-surfaces) | 371 merged pull requests (GitHub, counted 27 November 2026) |

```mermaid
flowchart TB
    subgraph HUMANS["I write the rules"]
        direction LR
        STEER["📜 Steering<br/>8 docs of non-negotiables"]
        SPEC["🗂 Specs<br/>features → tasks"]
        STEER --> SPEC
    end

    ISSUE["🎫 GitHub issue<br/>status:ready<br/>agent:role"]

    subgraph LOOP["Kiro Crew loop · dispatcher cron on a fixed schedule"]
        direction TB
        DISPATCH{{"⏱ Dispatcher<br/>claims the issue"}}
        DEV["🛠 Role agent builds<br/>platform · crypto · data · frontend"]
        HOOKS["🪝 Hooks on stop<br/>tone-check · scope-check"]
        PR["🔀 Pull request<br/>needs-qa"]
        CI["⚙ CI<br/>ci-gate · policy"]
        QA["👁 QA agent<br/>headless Chromium<br/>writes verdict.json"]
        FIX["🔁 Fix run<br/>failing logs fed back"]
        DISPATCH --> DEV --> HOOKS --> PR --> CI
        CI -- green --> QA
        CI -- red --> FIX
        QA -- fail --> FIX
        FIX --> PR
    end

    MERGE["✅ Squash-merge<br/>to main"]
    SHIP["📦 Image on GHCR<br/>Helm chart → cluster"]
    HUMAN["🙋 Handed to me<br/>a human decides"]

    SPEC -- "one task = one issue" --> ISSUE --> DISPATCH
    QA -- pass --> MERGE --> SHIP
    FIX -. "after 3 fix runs" .-> HUMAN

    classDef human fill:#1a1a1f,stroke:#8F46FF,color:#ffffff
    classDef loop fill:#8F46FF,stroke:#c9a7ff,color:#ffffff
    classDef gate fill:#2a1650,stroke:#8F46FF,color:#ffffff
    classDef win fill:#ff7a1a,stroke:#ffb27a,color:#0b0b0f
    classDef stop fill:#0b0b0f,stroke:#ff7a1a,color:#ffffff,stroke-dasharray:4 3
    class STEER,SPEC,ISSUE human
    class DISPATCH,DEV,PR,QA,FIX loop
    class HOOKS,CI gate
    class MERGE,SHIP win
    class HUMAN stop
    style HUMANS fill:#0b0b0f,stroke:#444,color:#ffffff
    style LOOP fill:#120a22,stroke:#8F46FF,color:#ffffff
    linkStyle default stroke:#b98cff,stroke-width:2px
```

The full runbook is in [docs/agent-loop.md](docs/agent-loop.md).

### Who wrote what

I wrote the steering, the specs, and the dispatcher and loop tooling: the QA prompt, CI and the agent prompts. I built the loop tooling directly, outside the specs. Most of the 383 non-merge commits on the base commit whose subject does not end in a pull request number are that direct work, with spec and steering changes (git, 3 December 2026). The role agents wrote the product: 292 of the 371 merged pull requests came from an agent branch (GitHub, counted 27 November 2026). Eleven issues were handed to me for a human decision (GitHub, counted 27 November 2026; [write-up §1](docs/kiro-writeup.md#1-kiro-surfaces), [§4](docs/kiro-writeup.md#4-spec-driven-development-compared-with-vibe-coding)).

## Good to know

These are also covered on [How it is sealed](https://revenant.devclef.se/how-it-is-sealed).

- The Revenant server holds half of the key and releases it on the opening date. That is what keeps the letter sealed until then.
- Your passkey is the signet ring, and the backup key card is the spare. Keep the card somewhere safe, since no one else holds a copy.
- Opening dates follow your local calendar. A letter sealed in the last hour before local midnight can shift by one day if daylight saving time changes in between.

## Principles, enforced in code

- **Data integrity.** Every number has value, unit, region, period, source and retrieval time. An honest "unavailable" beats a guess.
- **Neutrality.** No political side. Up and down get the same visual treatment, and no change is called good or bad.
- **Tone.** A dark room, one shaft of purple light, one orange seal. Spooky the way a quiet night is spooky.

## Stack, local run and deployment

TypeScript, Next.js (App Router), PostgreSQL with Drizzle, WebCrypto and WebAuthn in the browser, Zod, Vitest with fast-check. One Docker image (`ghcr.io/devclef/revenant`) and a Helm chart with its own Postgres in `deploy/helm/efterhand`.

Run these steps in order from the repository root. They need Node.js 22 (the line the Dockerfile uses), npm, and Docker.

```bash
# 1. Install the pinned dependencies from package-lock.json
npm ci

# 2. Start a throwaway Postgres for local use only (no password, bound to localhost)
docker run -d --name revenant-postgres -p 5432:5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=revenant postgres:16

# 3. Create .env from the example, then set these names in it (see the list below)
cp .env.example .env

# 4. Export the variables in .env to the shell, migrate the database,
#    and build the app with the persona letters sealed
set -a && . ./.env && set +a
npm run db:migrate
npm run build && npm run seal-personas

# 5. Start the app on http://localhost:3000
RP_ID=localhost APP_ORIGIN=http://localhost:3000 REAL_SEALING=on npm start
```

The variables in `.env.example` are `APP_VERSION`, `DATABASE_URL`, `RP_ID`, `APP_ORIGIN`, `REAL_SEALING`, `FIGURES_SOURCE`, `GITHUB_TOKEN`, `GITHUB_REPOSITORY` and `FRESHNESS_ASSIGNEE`. For a local run, set these in `.env`:

- `DATABASE_URL=postgres://postgres@localhost:5432/revenant`
- `RP_ID=localhost`
- `APP_ORIGIN=http://localhost:3000`
- `REAL_SEALING=on` (needed for `/seal`)

The other variables are for the deployment and the CI freshness check, and the local run does not need them. The `.env` file is ignored by git, so the values you set stay on your machine.

Then open `http://localhost:3000/demo/personas/us-maya` for the first persona letter, or `http://localhost:3000/demo/live` for the 30-second demo.

Passkeys need HTTPS on their domain, or `localhost`. Production runs at `revenant.devclef.se` on a self-hosted RKE2 cluster via Fleet.

Before a change is committed, run `./scripts/check.sh`, which runs lint, typecheck and tests as CI does.

## License

MIT. See [LICENSE](LICENSE).
