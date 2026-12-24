---
inclusion: always
---

# Tech

Efterhand holds letters people expect to open years from now. Prefer the simplest option that keeps the non-negotiables in `data-integrity.md` and `neutrality.md` intact, and never trade away a sealed letter's safety for convenience. The code began as a hackathon project, so some limits were sized for a demo (single replica, limits kept in process memory); say so when you meet one instead of building on it.

## Stack

| Layer | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict mode) everywhere | One language for frontend, backend and scripts. |
| App | Next.js, App Router, `output: "standalone"` | Server components and route handlers for the backend. No separate API server. |
| Database | PostgreSQL, deployed by the Helm chart | Database triggers enforce immutability of sealed data. |
| ORM | Drizzle, with SQL migrations | Triggers and constraints are written as raw SQL in migrations. |
| Scheduled jobs | Kubernetes CronJob running a script from the app image | Daily data fetch only. No HTTP endpoint for it. |
| Encryption | WebCrypto, in the browser only | Details in `crypto.md`. |
| Unlocking | WebAuthn passkeys with the PRF extension, via the browser API directly | No server-side WebAuthn library; the server never verifies assertions. |
| Cards and calendar | QR codes, printable cards and `.ics` generated in the browser | Backup key material must never reach the server. |
| Container | One Docker image for the app, migrations and the fetch job, at `ghcr.io/devclef/efterhand` | Built and pushed by GitHub Actions. |
| Deployment | Helm chart in this repo. The user deploys it with Fleet from a separate GitOps repo to their RKE2 cluster (Rancher on Harvester). | Details in `deploy.md`. |
| Domain | Set by `RP_ID` and `APP_ORIGIN`; production is `efterhand.com` | Passkeys are bound to the domain (RP ID) and need HTTPS. Never write a host name into application source; the chart defaults and the README may name it. |
| Package manager | npm | |

Not built: user accounts and login, email or any other delivery channel, LLM features, spam protection beyond the per-client limits on the letter and openings routes (spec 21), public events as opening triggers, languages other than English.

## Sealing and unlocking (summary)

Full rules, key hierarchy and threat model are in `crypto.md`, which loads when working on crypto code. These invariants apply everywhere:

- The browser encrypts. The server only ever stores ciphertext, the unencrypted header, and the per-letter time-lock `serverSecret`.
- A letter has a random content key that is wrapped twice: once with a key from the user's Efterhand passkey (WebAuthn PRF), and once with a backup key. Both wraps also require the `serverSecret`.
- The server releases the `serverSecret` only when its UTC clock is at or after `opens_at`. The client clock never decides.
- PRF support must be checked at sealing on the user's actual device. If it passes, the backup key is optional. If it fails, the backup key is required. The author may skip the passkey and seal with the backup key only.
- The backup key, PRF output and content key never leave the browser and are never logged.
- Recall answers and letter names are encrypted too, so the operator can't read them.
- "Your letters" is found with a token that only the passkey can produce. The server stores a hash of it (`crypto.md`, "The shelf"). Nothing about letters is stored on the device.

### PRF support

Support depends on the browser, operating system and passkey provider together. As of 2026, it works with iCloud Keychain on macOS and iOS 18+, Google Password Manager on Android, and Windows Hello only on Windows 11 24H2/25H2 with the February 2026 update and Chrome/Edge 147+ or Firefox 148+. Some third-party passkey managers don't support it. Never assume support from the user agent; always run the check in `crypto.md`.

## The letter is self-contained

A sealed letter carries everything needed to open and present it. It must not depend on the app's current metric catalogue, question wording, source adapters, or on any data source still existing. If a source disappears or the app changes, the letter still opens and shows exactly what was sealed.

The encrypted payload contains:

- The letter's name (from format 3).
- The letter text (plain text only, at most 5,000 characters).
- Every tracked figure with full provenance (value, unit, region, period, source, series ID, `source_url`, `retrieved_at`), both official and self-reported.
- Metric definitions as they were at sealing: display name, unit, region, source and series ID, so "now" data can be looked up later without the app's catalogue.
- The recall questions, written out in full at sealing time, with the answer sealed with each author question.
- Inputs and formula identifiers for any derived value (none beyond the then-vs-now change, which is computed at opening).
- A `format_version` for the payload schema.

The unencrypted header holds only what's needed to find, time-lock and unlock the letter (see `crypto.md`). Nothing in it reveals what the letter tracks.

Opening code must support every `format_version` ever sealed. Never change the meaning of an existing version; add a new one instead.

## Opening

1. Letter link loads. Before `opens_at`: the letter's seal, "still sealed", the date and the time left, nothing else.
2. After `opens_at`: unlock with passkey or backup key, verify, decrypt in the browser.
3. Show the sealed recall questions. For each author question the reader writes what they think they answered. Store the encrypted answers before anything sealed is displayed.
4. Reveal each author question with the testimony beside its sealed answer, then the letter, then the sealed figures.
5. For "now" figures, the browser downloads the latest figures for the whole catalogue and picks the series it needs locally, so the server never learns what a letter tracks. If a series is no longer available, the reveal says so and still shows the sealed figure.
6. Derived values (the then-vs-now change) are calculated in the browser.

## Cards and calendar file

All generated in the browser at sealing, after the seal is stored.

- **Letter card:** a printable card (the browser's print dialog) and an SVG image with a QR code of `https://<domain>/l/<letterId>`, the opening date, and nothing secret.
- **Backup key card:** a separate printable card with the letter link and the backup key, in text and as a QR code with the key in the URL fragment (see `crypto.md`). Never uploaded or cached by the server or a service worker.
- **`.ics` file:** one event at `opens_at` (stored and written in UTC), titled in Efterhand's voice, with the letter link in the description and `URL` field, and a reminder alarm. It contains no letter content, no figures and no key.

### Known limitation

Opening depends on Efterhand's server releasing the server secret. If the service or its database is gone, sealed letters cannot be opened. Options not built yet: let users download their encrypted envelope, and publish server secrets after `opens_at` so envelopes can be opened without Efterhand.

## Integrity enforcement

- Sealed tables have a `BEFORE UPDATE OR DELETE` trigger that raises an exception. Application code cannot change a sealed row.
- Anything that happens after sealing (encrypted recall answers, opening timestamps) goes in separate append-only tables that reference the sealed letter.
- The sealed envelope (header and ciphertext) is serialised as canonical JSON (RFC 8785) and hashed with SHA-256. The hash is computed in the browser, recomputed and checked by the server at sealing, stored alongside the envelope, and verified again at opening. The AES-GCM authentication tag separately proves the decrypted payload is unaltered.
- All timestamps are stored in UTC (`timestamptz`).
- The server enforces the allowed range for `opens_at`: at least 3 months after sealing for real letters. No letter opens sooner.

## Data sources

Each publisher gets one adapter that returns figures with full provenance (see `data-integrity.md`). Adapters never fill gaps or convert currencies.

The daily fetch job fetches every series in the current catalogue. Removing a series from the catalogue never affects sealed letters; their "now" figure is simply shown as unavailable.

Regions and currencies: **US** in USD, **EU** in EUR (EU-wide averages, wherever a source publishes one). Sweden is not built (see `product.md`).

What exists today: two adapters, `eia` (U.S. EIA weekly retail fuel prices) and `oil-bulletin` (European Commission Weekly Oil Bulletin, EU27 weighted average), and four weekly series in `src/lib/figures/catalogue.ts`: U.S. regular gasoline and diesel in USD per gallon, EU Euro-95 petrol and diesel in EUR per 1,000 litres. There is no BLS, Eurostat or SCB adapter, and no groceries or rent series. No new series are planned (issue 4).

A stored series is identified by its exact `source`, `series_id`, `unit` and `region` strings, in the database and inside sealed letters. Never reword them.

Where only an index exists, show it as an index with percentage change. Never convert an index into a price.

## Secrets and configuration

- All secrets come from environment variables. Today the only one is `DATABASE_URL`: both adapters read public files and no code reads an API key. Never commit them, and never log them. In Kubernetes they come from a Secret (see `deploy.md`).
- `RP_ID` and `APP_ORIGIN` are fixed configuration per installation: the production host and its `https://` origin, `localhost` for local development outside the cluster.
- Keep a `.env.example` listing every variable name with no values.

## Conventions

- Validate all request bodies at route handlers with Zod.
- Use parameterised queries only (Drizzle does this by default; raw SQL must use placeholders).
- Store numbers at full published precision as `numeric`, never as floating point. Round only for display.
- `lib/crypto` is browser-only and must never be imported by server code.
- Strict Content Security Policy. No third-party scripts or analytics on any page that seals or opens letters.
- Keep dependencies few and pinned through the lockfile, since injected JavaScript is the main risk to letter privacy.
- UI is English only. Dates and numbers are formatted for the figure's region.

## Keep the Helm chart in sync

The chart under `deploy/helm/` (one chart; today in the folder `revenant`, to be renamed `efterhand`) is part of the product, not an afterthought. Any change that adds or renames an environment variable, secret, port, health endpoint, migration step or scheduled job must update the chart, its `values.yaml`, and `.env.example` in the same change, and bump the chart `version`. See `deploy.md`.
