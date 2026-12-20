---
inclusion: always
---

# Structure

Planned layout. Update this file when the structure changes.

```
.
├── .kiro/
│   └── steering/            # These docs
├── .kiro/agents/            # Role agents (generated) and prompts/; see docs/agent-loop.md
├── .kiro/specs/             # Specs; each task is one GitHub issue
├── .github/
│   ├── agents.json          # Path ownership per role agent (source of truth)
│   ├── labels.json          # Labels used by the agent loop
│   └── workflows/           # ci (required ci-gate), pr-policy, build (image to GHCR)
├── docs/agent-loop.md       # Runbook for the Crew agent loop
├── tools/                   # Owner-only: agent generator, dispatcher, PR policy
├── scripts/check.sh         # Owner-only: the one "is this OK?" command
├── deploy/
│   └── helm/revenant/       # Helm chart with Postgres (see deploy.md); kept in sync with the app. No Fleet config here.
├── Dockerfile               # One image for web, migrations and the fetch job
├── content/
│   └── personas/            # Demo persona letters (text only, reviewed against neutrality.md)
│       ├── letters/samples.json  # Sample_Candidates for persona figure questions; shown on the Remember step, never sealed
│       ├── letters/answers.json  # Pre-written, fictional recollections for the text persona; shown on the Remember step, never sealed or stored
│       └── letters/sealed-answers.json  # The answers sealed with the text persona's questions (format v2)
├── drizzle/                 # SQL migrations, including immutability triggers
├── scripts/                 # fetch-figures (run by the CronJob), prefetch demo-window data, seal-personas
├── src/
│   ├── app/                 # Next.js App Router
│   │   ├── page.tsx         # Landing
│   │   ├── seal/            # Write letter, choose figures, opening date, lock, cards
│   │   ├── l/[id]/          # Letter link from the QR card: countdown, unlock, recall, reveal
│   │   ├── demo/
│   │   │   ├── personas/    # Demo 1: pre-sealed persona letters
│   │   │   └── live/        # Demo 2: seal with your own passkey, 30-second lock
│   │   └── api/
│   │       ├── letters/     # Prepare, seal, status, release serverSecret after opens_at
│   │       ├── openings/    # Append encrypted recall answers
│   │       ├── figures/     # Latest figures for the whole catalogue
│   │       └── health/      # Liveness/readiness probe; touches no letter data
│   ├── components/
│   │   ├── seal/            # Sealing ceremony UI
│   │   ├── reveal/          # Unsealing sequence, then vs now views
│   │   │   └── short-names.ts  # Short everyday names for receipts, keyed by sealed metric_id
│   │   ├── ceremony/        # The reveal Ceremony: Stages, motion, seal, recall scale, figures, close
│   │   │   └── scene/       # The Scene: tokens, Top_Bar, light, Soil, Soil_Canvas, Ghost (browser-only canvas chunk)
│   │   ├── landing/         # Landing sections below the hero: ritual, resurrection, no-seal, and a static Coven strip (one line, two links, no counts). No SampleReceipt.
│   │   ├── live/            # Live demo UI: write, seal with a passkey, 30-second wait, unlock
│   │   │   ├── desk/        # The /demo/live Write step: letter sheet, questions, envelope panel, receipt card, fold button
│   │   │   ├── seal-step/   # The /demo/live Press the seal step: text column, backup cards, links, press status line
│   │   │   └── occasions.ts # Occasions: letter starters and questions, client-side only, never stored
│   │   └── ui/              # Shared primitives (buttons, parchment surfaces, typography)
│   │       └── buttons.module.css  # the shared primary button
│   └── lib/
│       ├── crypto/          # Browser-only: WebAuthn PRF, HKDF, AES-GCM, backup key, envelope hash
│       │   └── simulated-port.ts  # Software passkey for live demo letters only (/demo/live); never reachable from /seal or /l/[id]
│       ├── seal-format/     # Versioned sealed payload schema (one module per format_version)
│       ├── cards/           # Browser-only: letter card (QR link) and backup key card (PDF)
│       ├── ics/             # Browser-only: calendar file for the opening date
│       ├── letter-store/    # Server-only: reads and appends letter, live demo letter and opening rows; per-client limits (rate-limit.ts)
│       ├── figures/         # Provenance types, comparability checks, then-vs-now change
│       ├── sources/         # One adapter per publisher: eia, bls, oil-bulletin, eurostat, scb
│       ├── recall/          # Writes recall questions at sealing time; they are then sealed
│       ├── events/          # Planned: event dates with provenance, for suggested opening dates after the MVP
│       └── db/              # Drizzle schema and client
└── .env.example
```

## Rules

- `.kiro/` (steering, specs, hooks) is committed to the repository and must never be added to `.gitignore`. The hackathon requires it.
- `lib/crypto`, `lib/cards` and `lib/ics` are browser-only. Server code must not import them.
- `lib/letter-store` is server-only. Browser code and client components must not import it.
- `lib/sources` adapters are the only code that talks to external data publishers. Everything else reads figures from the database.
- `lib/figures` is the only place that computes derived values like the then-vs-now change, so the formula shown to users and the formula used are the same code.
- Demo letters (personas and live) and real sealed letters live in separate tables (see `data-integrity.md`).
- `src/components/ceremony/scene/` holds the Scene shared by `/`, `/demo`, `/demo/personas/[key]`, `/demo/live` and `/l/[id]`. The ghost renders in the opening flow, from emergence to the break, and on home at 900 px and wider, holding the sealed envelope. `/demo` shows the envelope on soil without it. Its components render on the server and the client. `soil-canvas.ts` is browser-only and is loaded only by dynamic `import()`, never statically. The landing page (platform-dev) imports from this folder and does not edit it.
- User-facing copy follows `tone.md` and `neutrality.md`. Keep strings for the seal, recall and reveal flows together in their feature folders so they're easy to review.
- `crypto.md` loads automatically for `lib/crypto`, `lib/seal-format`, `api/letters`, `api/openings` and the persona sealing script. Keep crypto-related code inside those paths so the rules load when needed.
