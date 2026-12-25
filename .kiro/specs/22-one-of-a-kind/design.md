# Design: 22 One of a kind

## Contents

1. [Look](#look)
2. [The wax seal](#the-wax-seal)
3. [Flow and routes](#flow-and-routes)
4. [Screens](#screens)
5. [The Efterhand passkey and the shelf](#the-efterhand-passkey-and-the-shelf)
6. [Seal format 3](#seal-format-3)
7. [Database and API](#database-and-api)
8. [Code layout](#code-layout)
9. [Moving over without breaking main](#moving-over-without-breaking-main)
10. [Check hooks and new layout rules](#check-hooks-and-new-layout-rules)

## Look

### Tokens

Set on `[data-look="22"]`, which is on the root element of every page that has moved.

| Token | Value | Use |
|---|---|---|
| `--bg` | `#17181a` | Page |
| `--panel` | `#222427` | Cards, the question panel, the remember field |
| `--ink` | `#f1f1ef` | Text, filled buttons |
| `--on-ink` | `#17181a` | Text on filled buttons |
| `--muted` | `#a9acb1` | Secondary text, outlined button borders |
| `--line` | `#36383c` | Hairlines |
| `--field-line` | `#74787f` | Field borders (3:1 on `--bg` and `--panel`) |
| `--caret` | `#d8424f` | The text caret, and nothing else |
| `--focus` | `#f1f1ef` | 2 px outline, 3 px offset |

Wax colours belong to the wax and its swatches only. They are never used for text, borders, states or figures.

| Wax | Value |
|---|---|
| red | `#a3202c` |
| blue | `#3f5a9c` |
| green | `#3c7d62` |
| ochre | `#bd872e` |
| grey | `#7b8089` |
| bone | `#cdc4b3` |

### Type

Geist, variable, weights 400 and 500 (600 for the wordmark only). The file is `src/app/fonts/Geist-Variable.woff2` (SIL OFL 1.1, `Geist-OFL.txt`).

| Style | Size | Weight | Line height | Tracking |
|---|---|---|---|---|
| Home headline | `clamp(38px, 4.7vw, 60px)` | 500 | 1.02 | -0.035em |
| Screen heading | 34 px | 500 | 1.1 | -0.035em |
| Then and now answers | `clamp(26px, 3.4vw, 44px)` | 500 | 1.1 | -0.03em |
| Letter while writing | `clamp(23px, 2.5vw, 31px)` | 400 | 1.48 | -0.01em |
| Letter when read | 21 px | 400 | 1.6 | 0 |
| Body | 17 to 19 px | 400 | 1.5 | 0 |
| Labels | 16 px | 400 | 1.45 | 0 |

Nothing is smaller than 16 px. Figures use `font-variant-numeric: tabular-nums`.

### Controls

- **Filled button:** `--ink` on `--on-ink` text, height 54 px, radius 27 px, 18 px, weight 500. One per screen.
- **Outlined button:** 1 px `--muted` border, no fill, same size.
- **Text button:** underlined, 44 px tall.
- **Field:** `--bg` fill, 1 px `--field-line`, radius 10 px, 16 px side padding, label above it.
- **Box to tick:** native checkbox, 24 px, `accent-color: var(--ink)`.
- **Header:** the wordmark "Efterhand" and at most two text links. While writing, the links give way to "Leave". While sealing, to "Back".
- **Footer:** one line on Home and How it is sealed only: "How it is sealed", the source code link and the licence. No footer on the other screens.

Widths: writing column 900 px, reading column 720 px, reveal 1184 px. Side padding is 24 px on phones and `clamp(20px, 4vw, 48px)` above.

The phone screens (seal, sealed, letters, still sealed, unlock, remember, and every error) keep the same single column on a desktop: 420 px wide, centred, with the same order. They get no second column and no side panel.

## The wax seal

![Twenty-four seals from twenty-four hashes](wax/gallery.png)

[wax/reference.py](wax/reference.py) is the working reference. The TypeScript renderer is a port of it.

**Input:** a 64-character lowercase hex envelope hash, a wax colour, and a state (`blank`, `pressed`, `sealed`).

**Two steps:**

1. `params(hash)` turns bytes into integers: motif (6), count, turn, spread, mirror, centre, 32 beads, outline and grain. [wax/params.json](wax/params.json) holds 24 test vectors. The port must match them exactly.
2. `render(params, wax, state, size)` builds a height map, shades it once from the upper left, and tints it. The port must match [wax/gallery.png](wax/gallery.png) by eye. It does not have to match pixel by pixel: the reference uses a NumPy random generator, so the port needs its own seeded one (for example mulberry32 seeded with `grain`).

![Blank, pressed, sealed](wax/stages.png)

**Rules for the port:**

- Pure and deterministic: no `Math.random`, no clock. `Math.sin` and `Math.cos` are fine for the picture and forbidden in `params`.
- Browser canvas only, loaded with a dynamic `import()`. It must not add to the first load of `/` or `/l/[id]`.
- Use three box blurs in place of the FFT blur. Work at 512 px for pictures wider than 160 CSS px and at 256 px for the rest.
- One render at 256 px takes at most 60 ms on a desktop and 512 px at most 250 ms. Larger work is split over animation frames, so no task blocks for more than 50 ms.
- Results are cached in memory by hash, wax, state and size.
- No pattern may look like a religious, national or political symbol (`neutrality.md`). The motifs and counts in the reference were picked for that. Don't add motifs.
- An invalid hash gives the pressed state, never a made-up pattern.

**Component:** `<Wax hash? wax state size alt />` in `src/components/wax/`. It first shows a ready-made picture from `public/wax/` (`{wax}-blank.webp` or `{wax}-pressed.webp`), so there is never an empty hole, and swaps in the drawn one when it is ready. `public/wax/home-*.webp` are the five on Home. They come from the reference with the hashes in [wax/assets.json](wax/assets.json).

A drop shadow `0 10px 14px rgb(0 0 0 / .35)` sits under the wax on charcoal, and none on the printed card.

**Motion**

| Moment | What moves | Time |
|---|---|---|
| Holding | The wax sinks to 93% | 900 ms, the existing `SEAL_PRESS_HOLD_MS` |
| Released early | It returns | 300 ms, the existing `SEAL_PRESS_SETTLE_MS` |
| Hold complete | Blank becomes pressed | 120 ms |
| Stored | Pressed fades to sealed | 700 ms |
| Breaking | Two halves part, 22 px each way, turning 5 degrees | 600 ms |

With reduced motion each of these is a cut.

**Breaking:** the same picture is drawn twice with two clip paths along the crack in the reference mockup (`C + 18 sin(y/61) + 11 sin(y/23 + 1) + 6 sin(y/9.3)` in 1024 units). No new pattern is drawn.

The current `seal-relief` drawing stays until the last page has moved. Then it is deleted.

## Flow and routes

```mermaid
flowchart LR
  H["/ Home"] --> W[Letter]
  subgraph seal["/seal"]
    W --> Q[Questions and numbers] --> S[Seal]
    S -->|first time| C[Confirm passkey] --> D[Sealed]
    S -->|has a passkey| D
    S -.->|cancelled| X[Nothing was sealed] -.-> S
    S -.->|no passkey| B[Backup key only] --> D
  end
  D --> L["/letters Your letters"]
  H --> L
  H --> O["/open Open a letter"]
  L --> P
  O --> P
  subgraph letter["/l/[id]"]
    P{Date passed?} -->|no| ST[Still sealed]
    P -->|yes| U[Unlock] --> R[Remember] --> V[Reveal]
  end
```

| Route | State |
|---|---|
| `/` | Rebuilt |
| `/seal` | Rebuilt. Same URL |
| `/letters` | New |
| `/open` | New |
| `/l/[id]` | Rebuilt. Same URL and same `#k=` fragment, because printed cards point here |
| `/how-it-is-sealed` | Rebuilt. Same URL |

## Screens

Example text in the pictures (the Gothenburg job, 24 December) is sample content, not copy. Copy that is quoted below is final. All copy lives in a `copy.ts` beside its components, follows `tone.md` and passes the existing copy tests.

### Home

Replaced by [23-in-hindsight](../23-in-hindsight/design.md). This is the record of the first version.

[desktop](mockups/home.png) · [phone](mockups/home-phone.png)

- Five waxes in a row, the middle one largest. On a phone three show and the outer two are cut by the screen edge. They are decorative (`alt=""`) and don't move.
- "Memory drifts with time. A sealed letter doesn't."
- "Seal what you believe today. When it opens, say what you remember before you read a word. No two seals are the same."
- Button: "Write a letter". Header: "Your letters", "Open a letter". Footer: "How it is sealed".

### Letter

[desktop](mockups/write.png) · [phone](mockups/write-phone.png)

- The name is the `h1`'s place: a borderless input, label "Name this letter" (hidden), placeholder "Name this letter".
- The letter is a borderless textarea that grows with the text. Placeholder: "What is true today?" The page scrolls, never the field.
- The count shows from 4,500 characters: "{count} of 5,000 characters".
- "Give me a prompt" opens a list of the five occasion names in place, above the bar. Choosing one closes it.
- Bottom bar: where you are ("Letter / Questions / Seal", the current one in `--ink`, `aria-current="step"`) and "Next". On a phone the bar stays above the keyboard.
- "Leave" asks only when something is typed: "Leave without sealing?", "What you wrote is not saved anywhere.", buttons "Keep writing" (filled) and "Leave". The wordmark and the browser's own back do the same.

### Questions

[desktop](mockups/questions.png) · [phone](mockups/questions-phone.png)

- "What should you try to remember?" and "Answer now. You are asked again before the seal breaks."
- One panel per question: the question is an input, the answer a textarea labelled "Your answer today". Two or three questions stack. Each extra panel has "Remove".
- "Add a question" goes away at three. "Add a number from today" opens Numbers.
- With no questions left the text is "Add a question or a number, so there is something to answer when the letter opens."

```
┌ Letter / Questions / Seal ───────────┐
│ What should you try to remember?     │
│ ┌──────────────────────────────────┐ │
│ │ What am I most afraid of?        │ │
│ │ Your answer today                │ │
│ │ [ Losing the choir            ]  │ │
│ └──────────────────────────────────┘ │
│ ┌──────────────────────────────────┐ │
│ │ How long until it feels like home│ │
│ │ [ Six months                  ]  │ │
│ │                           Remove │ │
│ └──────────────────────────────────┘ │
│ Add a question   Add a number        │
│ My rent, 9,400 kr per month   Remove │
└──────────────────────────────────────┘
```

Numbers already added show as one line each under the panels.

### Numbers

[desktop](mockups/numbers.png) · [phone](mockups/numbers-phone.png)

Part of the Questions step, not a step of its own. "Done" goes back.

- "Add a number from today" and "You compare it when the letter opens. This is optional."
- Official figures: one row with a box to tick, name, value with unit, period and publisher. Region headings when both regions show. The first two rows show, and "Show {n} more" opens the rest. "Source details" stays reachable from each ticked row, as now.
- "A number only you know": name, amount, unit, region and period, with the existing rules. Region and period sit on a second row, and period is filled with today.
- When the figures can't be loaded, that section says so in one line and the rest works.

### Seal

[seal](mockups/seal.png) · [another wax](mockups/seal-blue.png) · [just sealed](mockups/seal-pressed.png) · fits

- "Opens in", minus, the length, plus, and the full date under it.
- Steps: first allowed date (shown as "3 months"), 6 months, 1 year (the default), 2, 3, 5 and 10 years. Minus and plus are disabled at the ends.
- The full date is a button. It opens the native date field for any allowed date. A typed date replaces the length with the nearest plain words, for example "14 months".
- The wax is a real `<button>` labelled "Hold to seal", with the same words under it. While held: "Keep holding".
- Six swatches: a radio group named "Wax colour". Each is 52 px with a 40 px disc. The picked one has a ring. Labels: "Red wax" and so on.
- "Save a backup key too. If you lose your passkey, nothing else opens this letter." Ticked at the start. Unticked, this appears under it, not ticked: "I understand that a lost passkey means a lost letter."
- "I already have an Efterhand passkey" switches to one prompt and turns into "Make a new passkey instead". It is already switched when the writer came from an open Your letters in the same visit.
- After the hold: the wax is pressed, and the words are "Waiting for your device", then "Sealing". Both are in a live region.
- Once stored: the pattern appears, "Sealed until {date}", "Nobody can open it before then.", "This seal is yours alone" and "Continue". Back is gone.

The press model (`live/press/press-hold.ts`) is reused unchanged. The prompt starts from the release handler, as now.

### Confirm passkey

[phone](mockups/confirm.png) · fits

First-time writers only, between the two prompts. "Passkey made. Now confirm it.", "Your device asks once more. This checks that the passkey can open the letter again.", button "Confirm your passkey", "Nothing is sealed yet." The wax is pressed in the chosen colour.

### Nothing was sealed

[phone](mockups/cancelled.png) · fits

One screen for every failure while sealing. The heading is always "Nothing was sealed". The wax is blank again.

| Cause | Text | Buttons |
|---|---|---|
| Cancelled or timed out | "You closed the prompt, or it timed out. Your letter is still here." | "Try again", "Seal with a backup key instead" |
| Had a passkey, none found | "Your device found no Efterhand passkey. Your letter is still here." | "Make a new passkey", "Try again" |
| This device can't lock with a passkey | "This device cannot lock a letter with a passkey. A backup key works just as well." | "Seal with a backup key", "Try again" |
| Network or server | "Your letter was not sealed. Check your connection and try again." | "Try again" |
| Busy (429 or 503) | "Efterhand is busy right now. Try again later. Your letter is still here." | "Try again" |
| Clock off | "Your device clock is off by too much. Check your device time and try again." | "Try again" |
| Date too soon | "A letter must open at least three months after it is sealed." | "Choose another date" |
| A figure is gone | "No figure is available for {name}. Choose different figures and try again." | "Change the numbers" |

**When the answer is lost.** If the seal request fails on the network, the browser asks `GET /api/letters/[id]` once before it says anything. If that returns `sealed` with the same `envelopeHash`, the letter is stored and the flow goes on to Sealed. Otherwise the screen above shows. This stops the page from saying "Nothing was sealed" about a letter that was.

### Backup key only

[phone](mockups/no-passkey.png)

"Your backup key", "This key is the only way to open this letter. Efterhand cannot recover it.", the key, "Copy the key", "Print the key card", the box "I have saved this key. I understand a lost key means a lost letter.", and "Seal with this key", which waits for the box. Clearing the clipboard stays as now.

### Sealed

[phone](mockups/sealed.png)

- The wax, "Sealed until {date}", "{name} can no longer be changed."
- "Add the date to my calendar" (filled), "Save my backup key" (only when there is one), "Save the letter card", "The calendar is your only reminder. Efterhand does not have your email."
- "Done" goes to `/letters`. With a backup key that is not yet confirmed as saved, "Done" is replaced by the existing confirmation box.
- "Save my backup key" and "Save the letter card" each open the card in place with "Print" and "Save as an image".
- Backup key only: "This letter won't show under Your letters. Keep its card, because it is the way back."

### Your letters

[before the passkey](mockups/letters-locked.png) · [open](mockups/letters.png)

- Before: "Only your passkey can show which letters are yours.", "Show my letters", "Open one letter instead".
- Open: the letter that most recently became ready is large at the top, with its name, "Sealed {how long ago}" and "Remember, then open". The rest is a grid of wax, name and date: two columns on a phone, four at 900 px. Other ready letters come first in the grid and say "Ready to open". Then the sealed ones, soonest first.
- No ready letter: no large one, only the grid.
- More than one line of name is cut to two lines.
- A name that can't be decrypted shows as "Letter of {sealing day}".

```
 Empty                                Failed
┌──────────────────────────┐        ┌──────────────────────────┐
│ Efterhand          Write │        │ Efterhand          Write │
│                          │        │                          │
│  No letters here yet     │        │  Your letters could not  │
│  This passkey has no     │        │  be reached              │
│  letters. An older       │        │  Check your connection   │
│  letter opens from its   │        │  and try again.          │
│  card or link.           │        │                          │
│ ( Write a letter )       │        │ ( Try again )            │
│ ( Open a letter  )       │        │ ( Open a letter )        │
└──────────────────────────┘        └──────────────────────────┘
```

Choosing a letter goes to `/l/[id]`. A ready letter asks for the passkey again there, because its key is different from the shelf's (see "Why two prompts").

### Open a letter

[phone](mockups/open.png)

"Scan the code on the letter card with your camera, or paste the letter link here." The field takes a full link, a link with `#k=`, or an ID. Anything else: "That is not a letter link. Copy all of it and try again." No camera is opened by the page.

### Still sealed

[phone](mockups/waiting.png) · fits

The letter's wax and colour, "Still sealed", "Opens {date}", "In {time left}" (two units, never seconds), "Add the date to my calendar". At zero the page asks the server again once, as now.

### Unlock

[phone](mockups/unlock.png) · fits

"Ready to open", "Sealed {date}. Unlocking shows your questions first, not the letter.", "Unlock with your passkey", "Use the backup key". The second opens one field in place:

```
│ Backup key                      │
│ [ 7K2M 9XQF 4TWB ...          ] │
│ That key does not look right.   │
│ ( Unlock with this key )        │
```

Letters with one way in show only that one. A `#k=` link fills the field and waits for the button. The existing messages for a wrong passkey, wrong key, wrong domain and no PRF stay, in this place. "Checking the seal." shows while it works.

### Remember

[phone](mockups/remember.png) · fits

- A small whole wax, "Still unbroken. Say what you remember first."
- The question is the `h1`. Under it: "What did you answer, {how long ago}?" The field fills the space left.
- Several questions: "1 of 3" at the right of the top line, "Next" in place of "Break the seal", and "Back" from the second on.
- A number question uses the same screen with a one-line field, the unit beside it and "No answer" in place of "I don't remember". The recall scale is dropped.

```
┌──────────────────────────────┐
│ (wax) Still unbroken.  3 of 3│
│                              │
│ What do you think a gallon   │
│ of gas cost then?            │
│ United States, December 2026 │
│ [ 3.50        ] USD          │
│                              │
│ ( Break the seal )           │
│       No answer              │
│       Back                   │
└──────────────────────────────┘
```

- While storing: "Recording your answers." If it fails: "Your answers could not be recorded. Nothing has been revealed yet." with "Try again". Answers stay.

"Break the seal" is a normal button. The old press-and-hold to break is dropped: the hold belongs to sealing, and the choice has been made by answering.

### Reveal

[desktop](mockups/reveal.png) · [phone](mockups/reveal-phone.png) · [several questions and numbers](mockups/reveal-numbers.png) · [the same on a phone](mockups/reveal-numbers-phone.png)

1. **First question:** "You remembered" on the left, the broken wax in the middle, "You wrote" on the right. On a phone they stack in that order. Answers longer than 160 characters use 21 px for both sides, so neither looks heavier.
2. **More questions:** one row each, the two texts side by side, no wax.
3. **The letter:** "The letter, {sealing date}. Unchanged since it was sealed.", then the text. The reading column is 720 px. "Unchanged" shows only after the hash check has passed, as now.
4. **Your numbers, then and now:** a table with "You remembered", "Then" and "Now". Under each name: unit, publisher, periods and the change. The formula and sources open from the name, as now. A number of the reader's own has no "Now": the cell says "Only you know". Under 600 px each row becomes a stack of label and value, not a sideways table.
5. "Save a copy" and "Write another".

- "I don't remember" shows as those words, in `--ink`, the same size as any answer.
- Letters in format 1 or 2 with a question that has no sealed answer show "You remembered" alone, at full width.
- The name is the page title and the `h1` (visually above the first question, 16 px, `--muted`). Without a name: "Your letter".
- **Save a copy** makes `efterhand-{sealing day}.txt` in the browser: name, dates, each question with both texts, the letter, the numbers with sources. The fingerprint is the last line.

### No letter here

[phone](mockups/not-found.png). "This link does not match a letter. Check that you copied all of it.", "Try another link", "Show my letters". HTTP 404. The general 404 says "Nothing here" with "Go to the home page". Errors in opening keep today's texts and get this layout.

### Cards

[both cards](mockups/cards.png) · [phone](mockups/cards-phone.png)

White, printable, Geist. The letter card has the wax without a shadow, "Opens {date}", the QR code, the link and the fingerprint. The backup key card has the QR code with the key, the key itself, and "Keep it like a house key. Anyone who holds this card can open the letter. Efterhand cannot replace it." Neither card shows the letter's name, because cards get lost.

### How it is sealed

[desktop](mockups/how.png) · [phone](mockups/how-phone.png)

"We keep your letter. We cannot read it.", five numbered statements, then the existing sections "Tied to one site", "Opening needs Efterhand", "The Fingerprint" and the browser risk, reworded for the reusable passkey. The fifth statement lists what Efterhand can see (Requirement 12.2).

## The Efterhand passkey and the shelf

Today each letter gets its own passkey, so nothing can list a person's letters. The writer has to keep every card. The owner wants letters kept by Efterhand and found again with the passkey, with nothing on the device.

**One passkey, many letters.** A person makes one Efterhand passkey and uses it for every letter. Each letter still has its own random `prfSalt`, so each letter still has its own key.

**A second salt finds the shelf.** WebAuthn PRF can evaluate two salts in one prompt.

```
passkey ── eval.first  = the letter's prfSalt ──► prfOutput ──► KEK_passkey   (unchanged)
        └─ eval.second = SHELF_SALT ────────────► shelfPrf
                                                   ├─ HKDF info "efterhand-shelf-token-v1" ─► shelfToken   (32 bytes)
                                                   └─ HKDF info "efterhand-shelf-name-v1"  ─► shelfNameKey (AES-256-GCM)
```

- `SHELF_SALT` = SHA-256 of the UTF-8 text `efterhand-shelf-salt-v1`. A constant.
- Both HKDFs use SHA-256 with a salt of 32 zero bytes and give 32 bytes.
- These three strings are frozen from the first release, like the ones in `crypto.md`.
- The browser sends `shelfToken`. The server stores and looks up `SHA-256(shelfToken)` only.
- `shelfNameKey` and `shelfPrf` never leave the browser.

**The name on the shelf.** Encrypted separately from the letter, so it can be shown before the opening date.

- Plain text: 2-byte big-endian length, the UTF-8 name, zero padding to 256 bytes. The fixed length hides how long the name is.
- AES-256-GCM, random 96-bit nonce, AAD = UTF-8 `letterId`. The ciphertext is always 272 bytes.

**Prompts**

| Moment | Call | Salts | Prompts |
|---|---|---|---|
| Sealing, first time | `create()`, then `get()` for that credential | letter, shelf | 2 |
| Sealing, returning | `get()` with no `allowCredentials` | letter, shelf | 1 |
| Your letters | `get()` with no `allowCredentials` | shelf as `first` | 1 |
| Opening a letter | `get()` for the letter's credential | letter | 1 |

- The checks in `crypto.md` stay: 32-byte output, the create output equals the get output when there is one, and wrap, unwrap, compare. For a returning writer the first and last apply.
- **No second output:** if the authenticator returns only the first value, the letter is still sealed with the passkey. It gets no shelf entry, and Sealed shows the "won't show under Your letters" text. Never ask for a third prompt.
- The passkey's name changes from "Efterhand letter · opens 5 Nov 2030" to "Efterhand letters · made 24 Dec 2026".
- A returning writer may pick an old one-letter passkey. That works. It starts a shelf for that passkey.

**Why two prompts to open from the shelf.** One prompt could release keys for everything on the shelf. Then one bad script on `/letters` could open every letter that is due. A key per letter, asked for on that letter's page, limits that to one letter.

**What this costs.** The owner accepted both on 24 December 2026:

1. Efterhand can see which letters share a shelf, though not whose they are.
2. Losing that one passkey locks every letter that has no backup key. This is why the backup key is on by default.

## Seal format 3

A new `src/lib/seal-format/v3/` and a registry entry. Formats 1 and 2 are not touched. New letters use 3.

- **Header:** format 2 plus `wax`: one of `red`, `blue`, `green`, `ochre`, `grey`, `bone`. Required. It is part of the header, so it is covered by the payload's AAD and by the envelope hash.
- **Payload:** format 2 plus `name`: 1 to 60 code points, trimmed, no control characters. Required.
- `formatVersion` and `format_version` are 3. Everything else, the key labels included, is as in format 2.
- A golden envelope `golden-v3-envelope.json` with its passkey output, backup key and expected payload, in the way the format 2 one is made.

The name is sealed too, so a letter opened with only its backup key still has it.

## Database and API

### Migration

```sql
ALTER TABLE "letters" ADD COLUMN "wax" text NOT NULL DEFAULT 'red'
  CHECK ("wax" IN ('red','blue','green','ochre','grey','bone'));

CREATE TABLE "letter_shelf" (
  "letter_id"       text PRIMARY KEY REFERENCES "letters"("id"),
  "shelf_hash"      bytea NOT NULL CHECK (octet_length("shelf_hash") = 32),
  "name_nonce"      bytea NOT NULL CHECK (octet_length("name_nonce") = 12),
  "name_ciphertext" bytea NOT NULL CHECK (octet_length("name_ciphertext") = 272)
);
CREATE INDEX "letter_shelf_hash_idx" ON "letter_shelf" ("shelf_hash");
```

- The same immutability triggers as `letters` (`revenant_forbid_change()`, update, delete and truncate).
- `GRANT SELECT, INSERT ON "letter_shelf" TO efterhand_runtime`, nothing more.
- Old rows get `red` from the default. No sealed row is updated.

### `POST /api/letters/seal`

The body gains an optional `shelf`: `{ token, nameNonce, nameCiphertext }`, base64url of 32, 12 and 272 bytes.

- `shelf` is refused with 400 when the envelope has no passkey wrap, or when its format is below 3.
- `letters.wax` is written from the parsed header.
- The shelf row is inserted in the same transaction as the letter. Both are stored or neither is.
- Formats 1 and 2 are still accepted, without `shelf`, until task 27 stops that.

### `GET /api/letters/[id]`

Before the opening date: `{ status: "sealed", opensAt, wax, envelopeHash }`. The last two are new. The hash is of an encrypted envelope and says nothing about the contents. It is already printed on the letter card.

After it: as now, plus `wax`.

### `POST /api/letters/shelf`

New, in `src/app/api/letters/shelf/route.ts`.

- Body: `{ token }`, 1 KiB at most. POST, so that the token is never in a URL or an access log.
- 200: `{ now, letters: [{ letterId, sealedAt, opensAt, wax, envelopeHash, nameNonce, nameCiphertext }] }`, newest first, 500 at most.
- An unknown token gives 200 and an empty list.
- 400 for a malformed body, 429 with the existing limited response, 500 without a value in it. `Cache-Control: no-store`.
- Limit: 30 requests in 10 minutes per client, in its own bucket.
- Never returned: the envelope, the server secret, the shelf hash, or whether a letter has been opened.

### Threats added to `crypto.md`

| Threat | Protection | Accepted risk |
|---|---|---|
| Database copy used to list someone's letters | Only `SHA-256(token)` is stored. The token has 256 bits. | Rows with the same hash belong together. |
| Operator reads names | AES-GCM with a key from the passkey, padded to one length. | None known. |
| Someone captures a token (XSS, a proxy that logs bodies) | CSP, POST body, no logging. | They can list dates, colours and hashes of that shelf, forever. They can't read names or open letters. |
| The one passkey is lost | Backup key on by default. | Letters without one are lost together. |

## Code layout

| Path | What | Role |
|---|---|---|
| `src/components/wax/` | `params.ts`, `render.ts`, `Wax.tsx`, `BrokenWax.tsx` | frontend-dev |
| `src/components/shell/` | `Page`, `Header`, `Footer`, `Button`, `TextButton`, `Field`, `Tick`, `LeaveDialog` | frontend-dev |
| `src/components/home/` | Home | frontend-dev |
| `src/components/write/` | Letter, Questions, Numbers, Seal, Confirm, Failure, BackupOnly, Sealed, `copy.ts` | frontend-dev |
| `src/components/letters/` | Your letters, Open a letter | frontend-dev |
| `src/components/open/` | Still sealed, Unlock, Remember, Reveal, `copy.ts` | frontend-dev |
| `src/lib/crypto/shelf.ts` | Token, name key, name encrypt and decrypt | crypto-dev |
| `src/lib/seal-format/v3/` | Format 3 | crypto-dev |
| `src/lib/letter-store/shelf.ts` | Shelf insert and lookup | crypto-dev |

**Keep and reuse the logic, replace the views.** These modules hold rules that are easy to break and are already tested. Import them, and move them only in task 25:
`live/seal-runner.ts`, `seal-machine.ts`, `useSealFlow.ts`, `press/press-hold.ts`, `press/usePressEnvelope.ts`, `write-draft.ts`, `author-questions.ts`, `form.ts`, `occasions.ts`, `real-opening.ts`, `clock.ts`, `build-payload.ts`, `figures-state.ts`, `catalogue-list.ts`, `seal-step/leave-guard.ts`, `seal-step/keep-gate.ts`, `seal-step/clipboard.ts`, `reveal/opening-machine.ts`, `useOpeningFlow.ts`, `receipts.ts`, `formula.ts`, `change-display.ts`, `display-*.ts`, `now-message.ts`, `same-period.ts`, and everything in `lib/recall`, `lib/figures`, `lib/ics`.

## Moving over without breaking main

`tools/qa/layout-check.mjs` and about 60 tests hold the old look in place: they look for the ghost, soil, orange and the serif. A page can't change while its checks demand the old one.

1. **The check learns both looks first** (task 2). A page whose root has `data-look="22"` gets the new rules below. A page without it gets the old rules, unchanged. So each page's own change switches its rules.
2. **Tokens and fonts are added beside the old ones** (task 1). Nothing old changes.
3. **Pages move one at a time** (tasks 9 to 24). A ticket that moves a page also deletes the tests that only described that page's old look (golden HTML, ghost, soil, serif, orange). It keeps every test about behaviour: gating, crypto calls, copy rules, neutrality, provenance, focus and reduced motion. It says in the PR which tests it deleted and why.
4. **`/seal` and `/l/[id]` move screen by screen.** Each screen sets `data-look` on its own root.
5. **Last, the old look is deleted** (tasks 25 and 26).

The two looks mix on `main` from task 9 on. `main` builds go to the `dev` tag only. Don't cut a `v*` release until task 28 is done.

## Check hooks and new layout rules

Hooks are the contract between pages and `tools/qa`. They are plain attributes on the element named.

| Hook | On |
|---|---|
| `data-look="22"` | The page root |
| `data-screen` | The page root: `home`, `letter`, `questions`, `numbers`, `seal`, `confirm`, `failed`, `backup-only`, `sealed`, `letters-locked`, `letters`, `open`, `waiting`, `unlock`, `remember`, `reveal`, `not-found`, `how` |
| `data-fits` | The page root, on the screens marked "fits" |
| `data-primary` | The one filled button |
| `data-wax="blank\|pressed\|sealed\|broken"` | Every wax |
| `data-press` | The wax button on Seal |
| `name="letter-name"`, `name="letter"` | The fields on Letter |
| `name="question-1"`, `name="answer-1"`, up to 3 | The fields on Questions |
| `name="backup-key"` | The key field on Unlock |
| `name="remember"` | The answer field on Remember |
| `name="backup"`, `name="no-backup-understood"`, `name="key-saved"` | The boxes on Seal, Backup key only and Sealed |
| `data-existing-passkey` | The "I already have an Efterhand passkey" button |

| Rule | Checks, at 1440x900 and 390x844 | Fails as |
|---|---|---|
| `N1` | No sideways scroll, also at 320 px | BLOCKER |
| `N2` | Exactly one `h1`, at most one `[data-primary]` | BLOCKER |
| `N3` | On `[data-fits]`, `[data-primary]` or `[data-press]` is fully inside the first screen | BLOCKER |
| `N4` | Buttons, links outside running text and fields are at least 44 px tall | BLOCKER |
| `N5` | No text is cut or overlaps other text or a control | BLOCKER |
| `N6` | Contrast of text at least 4.5:1, of field borders 3:1 | BLOCKER |
| `N7` | No `[data-ghost]`, `[data-ghost-pit]`, soil canvas, serif or old accent colour | BLOCKER |
| `N8` | Computed font is Geist and it has loaded | BLOCKER |

If a rule ID is already in use in the file, prefix it with `S22-`.
