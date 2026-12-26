# Efterhand

*Memory drifts with time. A sealed letter doesn't.*

Seal what you believe now, a goal, a worry, a decision. When it opens, you remember first, then read what you wrote.

The name is from the Swedish *i efterhand*: in hindsight. It runs at [efterhand.com](https://efterhand.com).

![Efterhand's home page: a red wax seal above the words Read what you believed, in hindsight.](docs/readme-home.png)

## Why a wax seal

Since 1735 the French Académie des sciences has kept *plis cachetés*, sealed envelopes that prove what someone knew, and when. A classroom time capsule works the same way: you write to your future self, and the letter comes back years later.

A wax seal proves the letter was not changed. It cannot stop your memory of it from changing. So before the seal breaks, Efterhand asks you to remember first. What you remember is stored, encrypted, before anything sealed is shown. Then you see it beside what you wrote. Efterhand never says what the gap means.

## How it works

![The Letter screen, with a short letter being written.](docs/readme-write.png)

1. **Write.** Write a letter to your future self, in plain text up to 5,000 characters. You can start from an occasion (the year ahead, work, family, a decision) or from a blank page. Add up to three questions in your own voice, and answer each one as you write.
2. **Add a receipt.** Optional. Add official fuel prices for the U.S. or the EU, or a number only you know, labelled as self-reported.
3. **Press the seal.** Pick an opening date at least 3 months away. Lock the letter with a passkey (fingerprint, face or device PIN), and keep a backup key card if you want a second way in. You can also seal with the backup key only. After this, the letter cannot be changed.
4. **Keep.** You get a letter card with a QR link, an optional backup key card, and an `.ics` calendar file for the opening date.
5. **Wait.** Scanning the letter card early shows that the letter is still sealed, and how long is left. Nothing about what is inside.
6. **Remember.** After the opening date, open the link and unlock with your passkey or backup key. For each question you wrote, you write what you think you answered.
7. **See the receipts.** Break the seal. Each question shows what you remembered beside the answer you sealed. Then the letter, in full. Then any figures, then and now, with the plain change between them.

## How a letter is sealed

| The wax seal | Efterhand |
|---|---|
| The folded paper that hides the page | Your browser encrypts the letter with AES-GCM. The server only stores ciphertext. |
| The signet ring that made it yours | A passkey with the WebAuthn PRF extension wraps the letter's key. A backup key wraps it a second time. |
| The archivist who will not open it early | The server holds a time-lock secret for each letter. It releases the secret only when its own UTC clock reaches `opens_at`. Neither the passkey nor the backup key opens the letter without it. |
| Wax that shows whether it was broken | A SHA-256 hash of the canonical envelope (JSON in RFC 8785 form), checked at sealing and again at opening, plus the AES-GCM tag. |

The passkey output, the backup key and the letter's key never leave your browser. The operator cannot read letters, personal numbers or what you remembered. Passkey PRF support depends on your browser, system and passkey manager, so Efterhand checks it on your device when you seal. If it fails, the backup key is required.

The letter card and the backup key card print from your browser. The backup key card is the only place the backup key exists, and it opens the letter on its own after the opening date. Keep it like a house key.

The page [How it is sealed](https://efterhand.com/how-it-is-sealed) explains this in plain words.

## Figures

Figures are an optional extra. Each one carries its value, unit, region, period, source, series ID, source link and the time it was fetched. A sealed letter holds its figures inside it, so it still opens if a source goes away.

Two adapters fetch them: `eia` (U.S. Energy Information Administration) and `oil-bulletin` (European Commission, Weekly Oil Bulletin). A daily job fetches four weekly fuel series:

| Series | Unit | Region | Source |
|---|---|---|---|
| Regular gasoline (all formulations), retail price | USD per gallon | U.S. | EIA |
| No. 2 diesel, retail price | USD per gallon | U.S. | EIA |
| Euro-super 95 petrol, retail price including taxes | EUR per 1,000 litres | EU27, weighted average | Weekly Oil Bulletin |
| Automotive diesel, retail price including taxes | EUR per 1,000 litres | EU27, weighted average | Weekly Oil Bulletin |

Both adapters read public files and need no credentials. The only secret the app reads is `DATABASE_URL`.

## Run it locally

You need Node.js 22.13 or later (the Dockerfile uses 22), npm, and Docker for a throwaway Postgres. Run these steps from the repository root.

```bash
# 1. Install the pinned dependencies
npm ci

# 2. Start a local Postgres (no password, bound to localhost)
docker run -d --name efterhand-postgres -p 127.0.0.1:5432:5432 \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=efterhand postgres:17-alpine

# 3. Create .env from the example and set the values listed below
cp .env.example .env

# 4. Load .env, run the migrations and build
set -a && . ./.env && set +a
npm run db:migrate
npm run build

# 5. Start the app on http://localhost:3000
npm start
```

Set these in `.env` for a local run:

- `DATABASE_URL=postgres://postgres@localhost:5432/efterhand`
- `RP_ID=localhost`
- `APP_ORIGIN=http://localhost:3000`

`.env.example` lists every variable with a short note. The others are for a deployment or the CI freshness check. Leave them empty for a local run. `.env` is ignored by git.

`npm run db:migrate` needs the Postgres from step 2 to be running. Without it, it prints `Migration failed` and nothing is changed.

`npm start` prints a warning that `next start` does not work with `output: standalone`. For a local run you can ignore it: the pages and `/api/health` still answer. The image runs `node server.js` from the standalone output instead.

Passkeys need HTTPS on their own host, or `localhost`. Before you commit, run `bash scripts/check.sh`. It runs lint, typecheck and tests as CI does.

## Deploy

One image runs the web app, the migrations and the daily fetch: `ghcr.io/devclef/efterhand`. The Helm chart in `deploy/helm/efterhand` deploys it with its own Postgres. Its [README](deploy/helm/efterhand/README.md) covers the Secret to create, the install command and every value.

Passkeys are bound to the host a letter was sealed on. Set `RP_ID` to the host and `APP_ORIGIN` to its `https://` origin, and do not change them once letters are sealed.

## Principles

- **Data integrity.** Every number has a source, period, unit and region. Nothing is invented, estimated or filled in. An honest "unavailable" is shown instead of a guess. Sealed data never changes, and database triggers enforce it.
- **Neutrality.** Efterhand never takes a political side. Up and down look the same, and no change is called good or bad. It only shows you your own words and real data.
- **Privacy.** Your browser encrypts everything. The operator cannot read letters, personal numbers or what you remembered.

## Where the code came from

The code began as Revenant, a hackathon project. Efterhand is the product from here on. The agent loop that builds it is described in [docs/agent-loop.md](docs/agent-loop.md).

## License

MIT. See [LICENSE](LICENSE).
