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

Options: `--out <folder>` (default `product-walk-shots`, ignored by Git), `--skip-build` (reuse `.next`), `--walks passkey,formats,backup-only,pages`, `--chromium <path>`.

Exit codes: `0` every walk finished, `1` at least one failure, `2` the walk could not start.

Screenshots go to `product-walk-shots/<run>/<part>/<nn>-<screen>.png`. `product-walk-shots/report.md` puts each one beside its mockup and lists every failure.

## What it walks

| Walk | What happens |
|---|---|
| `passkey` | Home, then `/seal`: write, make a passkey, seal. From Questions it opens Numbers with "Add a number from today", and "Done" goes back. Find the letter under Your letters. Seal a second letter with the same passkey, in blue wax, and see both. |
| `formats` | Each QA seed below: a still-sealed letter shows only its seal; the others unlock, then Remember, Reveal and Save a copy. The `questions` seed opens from its QR link. |
| `backup-only` | `/seal` with the backup key only, the backup key card and its print view, then the card's link. The link shows Still sealed and does not open the letter, because a new letter opens three months later at the earliest. |
| `pages` | How it is sealed (`/how-it-is-sealed`). A letter link with a well-formed ID that no letter has: "No letter here". Open a letter (`/open`): a letter link put in the field must lead to that letter, which is still sealed. Then a seal on a device that refuses every passkey prompt, which must end on "Nothing was sealed" with the cause `cancelled`. |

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

The walk never prints a seed's backup key. Keys are taken out of failure messages, and a filled key field is covered with a grey box in the screenshots. The `backup-only`, `card` and `print` shots do show the key of the throwaway letter that the walk sealed.

Two things keep the walk from acting too early. A "One moment" status line does not count as a screen. And the walk waits until a wax shows its pattern before it shoots or goes on.

Opening formats 1 and 2 is proved by `src/test/qa-letters-formats.test.ts`. It opens every seed with the real opening code (`src/lib/crypto/open.ts`), checks the envelope hash, and refuses a wrong PRF output, a wrong route and a bad stored hash. That test needs no database or browser and runs in CI.

## Result of this run

Run on 27 December 2026 on the dev machine, with `node tools/qa/product-walk.mjs --skip-build` on a fresh `next build` of the same app code. `DATABASE_URL` named a throwaway Postgres 17 on that machine, which has no Docker or Podman.

All 20 runs finished: 360 screens, 0 failures. "Reached" below means that the walk got to the screen in all five runs (1440x900, 390x844, 320x640, reduced motion, keyboard only) and shot it. A person still has to judge each picture beside its mockup. The agent looked at each screen at 390x844, and at the main ones at 1440x900 and 320x640.

The pictures are not in Git. Before closing #144, the owner runs `node tools/qa/product-walk.mjs` once, looks at `product-walk-shots/report.md`, and adds the pictures to the PR. Spec 23 says not to cut a `v*` release until #144 is done.

| Screen | Walks | Shot at | Mockup (desktop) | Mockup (phone, under 600 px) | Result |
|---|---|---|---|---|---|
| `home` | passkey | `product-walk-shots/<run>/<part>/<nn>-home.png` | `.kiro/specs/23-in-hindsight/mockups/home.png` | `.kiro/specs/23-in-hindsight/mockups/home-phone.png` | reached |
| `letter` | passkey, backup-only | `…/<nn>-letter.png` | `.kiro/specs/22-one-of-a-kind/mockups/write.png` | `.kiro/specs/22-one-of-a-kind/mockups/write-phone.png` | reached |
| `questions` | passkey, backup-only | `…/<nn>-questions.png` | `.kiro/specs/22-one-of-a-kind/mockups/questions.png` | `.kiro/specs/22-one-of-a-kind/mockups/questions-phone.png` | reached |
| `numbers` | passkey (first letter) | `…/<nn>-numbers.png` | `.kiro/specs/22-one-of-a-kind/mockups/numbers.png` | `.kiro/specs/22-one-of-a-kind/mockups/numbers-phone.png` | reached; see note 1 |
| `seal` | passkey, backup-only | `…/<nn>-seal.png` | `.kiro/specs/22-one-of-a-kind/mockups/seal.png` | none | reached; see issue 4 |
| `seal-blue` | passkey (second letter) | `…/<nn>-seal-blue.png` | `.kiro/specs/22-one-of-a-kind/mockups/seal-blue.png` | none | reached |
| `seal-stored` | passkey, backup-only | `…/<nn>-seal-stored.png` | `.kiro/specs/22-one-of-a-kind/mockups/seal-pressed.png` | none | reached |
| `confirm` | passkey, backup-only | `…/<nn>-confirm.png` | `.kiro/specs/22-one-of-a-kind/mockups/confirm.png` | none | reached |
| `failed` | backup-only | `…/<nn>-failed.png` | `.kiro/specs/22-one-of-a-kind/mockups/no-passkey.png` | none | reached; see issue 3 |
| `cancelled` | pages | `…/<nn>-cancelled.png` | `.kiro/specs/22-one-of-a-kind/mockups/cancelled.png` | none | reached |
| `backup-only` | backup-only | `…/<nn>-backup-only.png` | `.kiro/specs/22-one-of-a-kind/mockups/no-passkey.png` | none | reached |
| `sealed` | passkey, backup-only | `…/<nn>-sealed.png` | `.kiro/specs/22-one-of-a-kind/mockups/sealed.png` | none | reached |
| `card` | backup-only | `…/<nn>-card.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards-phone.png` | reached |
| `print` | backup-only | `…/<nn>-print.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards.png` | `.kiro/specs/22-one-of-a-kind/mockups/cards-phone.png` | reached |
| `letters-locked` | passkey | `…/<nn>-letters-locked.png` | `.kiro/specs/22-one-of-a-kind/mockups/letters-locked.png` | none | reached |
| `letters` | passkey | `…/<nn>-letters.png` | `.kiro/specs/22-one-of-a-kind/mockups/letters.png` | none | reached |
| `waiting` | formats, backup-only, pages | `…/<nn>-waiting.png` | `.kiro/specs/22-one-of-a-kind/mockups/waiting.png` | none | reached; see issue 4 |
| `unlock` | formats | `…/<nn>-unlock.png` | `.kiro/specs/22-one-of-a-kind/mockups/unlock.png` | none | reached |
| `remember` | formats | `…/<nn>-remember.png` | `.kiro/specs/22-one-of-a-kind/mockups/remember.png` | none | reached |
| `reveal` | formats | `…/<nn>-reveal.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal-phone.png` | reached |
| `reveal` (with figures) | formats (`figures`, `v1-backup`, `v3-backup` seeds) | `…/<nn>-reveal.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal-numbers.png` | `.kiro/specs/22-one-of-a-kind/mockups/reveal-numbers-phone.png` | reached |
| `reveal saved` | formats | `…/<nn>-reveal-saved.png` | as `reveal` | as `reveal` | reached |
| `open` | pages | `…/<nn>-open.png` | `.kiro/specs/22-one-of-a-kind/mockups/open.png` | none | reached |
| `how` | pages | `…/<nn>-how.png` | `.kiro/specs/22-one-of-a-kind/mockups/how.png` | `.kiro/specs/22-one-of-a-kind/mockups/how-phone.png` | reached |
| `not-found` | pages | `…/<nn>-not-found.png` | `.kiro/specs/22-one-of-a-kind/mockups/not-found.png` | none | reached; differs, see issue 1 |

Notes:

1. A shot shows the whole page, so the bar with "Done" lies across the middle of a long page like `numbers`. In the browser it stays at the bottom of the window.
2. `seal-stored` is the Seal screen just after the letter is stored. Its `data-screen` is still `seal`. `cancelled` has the `data-screen` `failed`.
3. `Shot at` can end in a number (`seal-2`) when a walk sees a screen more than once.

### Mockups left out on purpose

Every other picture in the two mockup folders is in the table above. `src/test/product-walk.test.ts` fails when one is in neither list.

| Mockup | Why |
|---|---|
| `.kiro/specs/22-one-of-a-kind/mockups/home.png` | Spec 23 replaced this Home. The walk uses spec 23's `home.png`. |
| `.kiro/specs/22-one-of-a-kind/mockups/home-phone.png` | Spec 23 replaced this Home. The walk uses spec 23's `home-phone.png`. |

## Problems found

These are the issues for the owner to open. The agent may not call GitHub. Screenshot paths are from a run at 390x844.

1. **A letter link that matches no letter does not get the "No letter here" of the design.** For a well-formed unknown ID the page says "Check the link and try again." and offers "Go to the home page" and "Seal a letter". The design has "Check that you copied all of it.", "Try another link" and "Show my letters". It also answers HTTP 200, where the design says 404. A malformed ID does answer 404, with the design's text but only "Go to the home page", because `BUILT_ROUTES` in `src/components/not-found/copy.ts` still says that `/open` and `/letters` are not built. Screenshot: `product-walk-shots/pages-390x844-default/letter-not-found/02-not-found.png`.
2. **Look at the pictures before closing #144.** Run `node tools/qa/product-walk.mjs` from the worktree root, on a machine with Docker or Podman or with `DATABASE_URL` set. Open one issue per difference that matters. Screenshot: all of `product-walk-shots/report.md`.
3. **`failed` sits beside the wrong picture.** `no-passkey.png` shows the Backup key only screen. No mockup shows "Nothing was sealed" for a device that cannot lock with a passkey. The nearest is `cancelled.png`. Screenshot: `product-walk-shots/backup-only-390x844-default/seal/05-failed.png`.
4. **Small differences from the mockups to accept or fix.** On `seal`, "Back" is at the right beside the name; the mockup has "Back" alone at the left. On `waiting`, "Add the date to my calendar" is filled; the mockup has it outlined. On `open`, the button says "Open the letter"; the mockup says "Continue". Screenshots: `product-walk-shots/passkey-390x844-default/first-letter/05-seal.png`, `product-walk-shots/pages-390x844-default/open-a-letter/04-waiting.png` and `product-walk-shots/pages-390x844-default/open-a-letter/03-open.png`.
5. **Some screens have no phone mockup of their own:** `seal`, `seal-blue`, `seal-stored`, `confirm`, `failed`, `cancelled`, `backup-only`, `sealed`, `letters-locked`, `letters`, `waiting`, `unlock`, `remember`, `open` and `not-found`. Each has one picture, and the walk puts it beside both sizes. Screenshot: none.

## What the walk does not cover

- A real phone. The walk sets phone sizes in desktop Chromium.
- A passkey synced to a second device. The virtual authenticator lives in one browser only.
- A printed QR code. The walk opens the link the code holds; it does not print or scan.
- A screen reader. The keyboard run uses Tab, Enter, Space and one arrow key (for the wax colours) only.
- The letter card. The walk opens and prints the backup key card only.
- A number in a new letter. The walk opens Numbers and leaves it empty. The seeds with figures cover the Reveal.
