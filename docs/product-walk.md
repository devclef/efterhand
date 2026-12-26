# The whole-product walk

`tools/qa/product-walk.mjs` walks Efterhand the way a person would (issue #144). It builds the app with `next build`, starts it with `next start` against a throwaway Postgres, and drives headless Chromium. A Chrome DevTools virtual authenticator answers every passkey prompt. The demo routes and the simulated passkey are never used.

## How to run it

From the worktree root, on a machine with Docker or Podman:

```sh
npm ci
node tools/qa/product-walk.mjs
```

It uses Chromium at `/usr/bin/chromium`, or the path in `CHROMIUM_PATH` or `--chromium <path>`.

Without Docker or Podman, point it at a throwaway database. The name must contain `test` or `qa`:

```sh
DATABASE_URL=postgres://postgres:<password>@127.0.0.1:5432/efterhand_qa node tools/qa/product-walk.mjs
```

Options: `--out <folder>` (default `product-walk-shots`, ignored by Git), `--skip-build` (reuse `.next`), `--walks passkey,formats,backup-only`, `--chromium <path>`.

Exit codes: `0` every walk finished, `1` at least one failure, `2` the walk could not start.

Screenshots go to `product-walk-shots/<run>/<part>/<nn>-<screen>.png`. `product-walk-shots/report.md` puts each one beside its mockup and lists every failure.

## What it walks

| Walk | What happens |
|---|---|
| `passkey` | Home, then `/seal`: write, make a passkey, seal. Find it under Your letters. Seal a second letter with the same passkey and see both. |
| `formats` | Each QA seed below: a still-sealed letter shows only its seal; the others unlock, then Remember, Reveal and Save a copy. The `questions` seed opens from its QR link. |
| `backup-only` | `/seal` with the backup key only, the backup key card and its print view, then the card's link. The link shows Still sealed and does not open the letter, because a new letter opens three months later at the earliest. |

Each walk runs at 1440x900, 390x844 and 320x640, once more with reduced motion at 1440x900, and once by keyboard only at 1440x900.

QA seeds (`tools/qa/qa-letters.mjs`, `QA_SEEDS`):

| Format | Seed | Unlock | Still sealed | Holds a figure |
|---|---|---|---|---|
| 1 | `v1-backup` | backup key | no | yes |
| 1 | `v1-passkey` | passkey | no | no |
| 1 | `v1-still-sealed` | backup key | yes | no |
| 2 | `questions` | backup key | no | no |
| 2 | `figures` | backup key | no | yes |
| 2 | `still-sealed` | backup key | yes | no |
| 2 | `v2-passkey` | passkey | no | no |
| 3 | `v3-backup` | backup key | no | yes |
| 3 | `v3-passkey` | passkey | no | no |
| 3 | `v3-still-sealed` | backup key | yes | no |

A format 1 letter has no answers sealed with its questions. So on a format 1 Reveal the walk expects "You remembered" and no "You wrote". On formats 2 and 3 it expects both.

The `formats` walk also checks these things:

- **Figures.** Before it shoots a Reveal with figures, it waits until the Now column no longer says "Loading this figure." It fails after 35 seconds.
- **Save a copy.** It reads the downloaded file. The walk fails if the file does not hold that seed's letter text.
- **The QR link.** It opens the `questions` seed at `/l/<id>#k=<key without hyphens>`, the link a backup key card's QR code holds. The key field must be filled and the key must be gone from the address bar. The walk then unlocks without typing the key and goes on to the Reveal. The other backup key seeds have their key typed.

The walk never prints a seed's backup key. Keys are taken out of failure messages, and a filled key field is covered with a grey box in the screenshots.

Opening formats 1 and 2 is proved by `src/test/qa-letters-formats.test.ts`. It opens every seed with the real opening code (`src/lib/crypto/open.ts`), checks the envelope hash, and refuses a wrong PRF output, a wrong route and a bad stored hash. That test needs no database or browser and runs in CI.

## Result of this run

The walk has not run on the dev machine. That machine has no Docker, no Podman, no Postgres and no `DATABASE_URL`. The script stopped with exit `2` and printed:

```
product-walk: the product walk needs Docker or Podman to start a throwaway Postgres, or DATABASE_URL naming a throwaway test or qa database (for example postgres://postgres:<password>@127.0.0.1:5432/efterhand_qa). Then run: node tools/qa/product-walk.mjs
```

So no screenshots exist yet. The table below is what the walk will shoot, with the mockup each shot is put beside.

Before closing #144, the owner runs `node tools/qa/product-walk.mjs` on a machine with Docker or Podman. Then the owner adds the pictures from `product-walk-shots/report.md` to this table, in place of "not run".

| Screen | Walks | Shot at | Mockup (desktop) | Mockup (phone, under 600 px) | Result |
|---|---|---|---|---|---|
| `home` | passkey | `product-walk-shots/<run>/<part>/<nn>-home.png` | `.kiro/specs/23-in-hindsight/mockups/home.png` | `.kiro/specs/23-in-hindsight/mockups/home-phone.png` | not run |
| `letter` | passkey, backup-only | `…/<nn>-letter.png` | `.kiro/specs/22-one-of-a-kind/mockups/write.png` | `.kiro/specs/22-one-of-a-kind/mockups/write-phone.png` | not run |
| `questions` | passkey, backup-only | `…/<nn>-questions.png` | `.kiro/specs/22-one-of-a-kind/mockups/questions.png` | `.kiro/specs/22-one-of-a-kind/mockups/questions-phone.png` | not run |
| `seal` | passkey, backup-only | `…/<nn>-seal.png` | `.kiro/specs/22-one-of-a-kind/mockups/seal.png` | none | not run |
| `confirm` | passkey, backup-only | `…/<nn>-confirm.png` | `.kiro/specs/22-one-of-a-kind/mockups/confirm.png` | none | not run |
| `backup-only` | backup-only | `…/<nn>-backup-only.png` | none | none | not run |
| `failed` | backup-only | `…/<nn>-failed.png` | `.kiro/specs/22-one-of-a-kind/mockups/no-passkey.png` | none | not run |
| `sealed` | passkey, backup-only | `…/<nn>-sealed.png` | `.kiro/specs/22-one-of-a-kind/mockups/sealed.png` | none | not run |
| `card` | backup-only | `…/<nn>-card.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards-phone.png` | not run |
| `print` | backup-only | `…/<nn>-print.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards-phone.png` | not run |
| `letters-locked` | passkey | `…/<nn>-letters-locked.png` | `.kiro/specs/22-one-of-a-kind/mockups/letters-locked.png` | none | not run |
| `letters` | passkey | `…/<nn>-letters.png` | `.kiro/specs/22-one-of-a-kind/mockups/letters.png` | none | not run |
| `waiting` | formats, backup-only | `…/<nn>-waiting.png` | `.kiro/specs/22-one-of-a-kind/mockups/waiting.png` | none | not run |
| `unlock` | formats | `…/<nn>-unlock.png` | `.kiro/specs/22-one-of-a-kind/mockups/unlock.png` | none | not run |
| `remember` | formats | `…/<nn>-remember.png` | `.kiro/specs/22-one-of-a-kind/mockups/remember.png` | none | not run |
| `reveal` | formats | `…/<nn>-reveal.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal-phone.png` | not run |
| `reveal` (with figures) | formats (`figures`, `v1-backup`, `v3-backup` seeds) | `…/<nn>-reveal.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal-numbers.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal-numbers-phone.png` | not run |
| `reveal saved` | formats | `…/<nn>-reveal-saved.png` | as `reveal` | as `reveal` | not run |

## Problems found

The walk did not run, so it found no screen problems. These are the issues for the owner to open. The agent may not call GitHub.

1. **Run the whole-product walk on a machine with Docker or Podman before closing #144.** Run `node tools/qa/product-walk.mjs` from the worktree root. Add the pictures from `product-walk-shots/report.md` to the screen table above and to the PR. Open one issue per failure listed in `product-walk-shots/report.md`, each with its screenshot path (`product-walk-shots/<run>/<part>/<nn>-<screen>.png`). Screenshot: none, the walk could not start here.
2. **The walk has never run in a real browser.** Its plan, mockup map, report and keyboard steps are unit-tested in `src/test/product-walk.test.ts`. The parts that talk to `next start`, Postgres and the virtual authenticator are not. A first run may fail in the script itself, not the product. Screenshot: none.
3. **Some screens have no phone mockup to compare against:** `seal`, `confirm`, `failed`, `sealed`, `letters-locked`, `letters`, `waiting`, `unlock` and `remember`. The phone shots will sit beside the desktop mockup. Screenshot: none.
4. **The `backup-only` notice has no mockup.** Its shot is listed with "no mockup". Screenshot: none.

## What the walk does not cover

- A real phone. The walk sets phone sizes in desktop Chromium.
- A passkey synced to a second device. The virtual authenticator lives in one browser only.
- A printed QR code. The walk opens the link the code holds; it does not print or scan.
- A screen reader. The keyboard run uses Tab, Enter and Space only.
