# Design: 23 In hindsight

Look, tokens, type and controls come from [spec 22's design.md](../22-one-of-a-kind/design.md). This file only says what is different on Home. Text in quotation marks is final. The outer quotation marks are not part of the copy.

[desktop](mockups/home.png) · [phone](mockups/home-phone.png)

## The page

```
┌ header    Efterhand · note        links ┐
│ hero      wax, h1, text, button, facts  │
│ ─────────────────────────────────────── │
│ gap       remembered · wax · wrote      │
│ ─────────────────────────────────────── │
│ steps     1 · 2 · 3                     │
│ ─────────────────────────────────────── │
│ why       reason · four things          │
│ ─────────────────────────────────────── │
│ close     tagline, outlined button      │
└ footer    as today                      ┘
```

Each `─` is a 1 px `--line` rule across the column. The hero, the gap and the close are centred. Steps and why are left-aligned. The column stays 1184 px wide, and the breakpoint stays 720 px.

## Copy

### Header

- Wordmark "Efterhand", links "Your letters" and "Open a letter", as today.
- Note under the wordmark: "From the Swedish “i efterhand”: in hindsight"

### Hero

- `h1`, in two lines from 720 px: "Read what you believed," and "in hindsight."
- Text: "Write a letter to yourself about what is true today. Seal it, and open it on a date you choose, once you know how things went."
- Filled button: "Write a letter"
- Facts under the button: "Sealed for at least 3 months. No account. We cannot read it."

### The gap

- `h2`: "Before you read it, you say what you remember."
- Question: "Why am I taking this job?"
- "You remembered": "For the money, mostly."
- "You wrote": "To find out if I can lead a team."
- Under it: "An example, opened after a year. Efterhand shows you both answers and adds nothing."

### How it works

`h2`: "How it works"

| `h3` | Text |
|---|---|
| "1. Write and seal" | "Write what you believe, and answer up to three questions for later. Pick a date at least 3 months away." |
| "2. Let time pass" | "Nobody can open the letter early, not even you. It is encrypted, so we cannot read it." |
| "3. Remember, then read" | "Say what you think you answered. Then the seal breaks, and you see both." |

### Why

- `h2`: "Why seal a belief?"
- Text: "Once you know how something went, it is hard to recall what you thought before. A sealed letter keeps the thought as it was, so you can meet it again."
- List: "A decision you are about to make", "What you hope this year holds", "What worries you at work", "How things are with your family"

The list is plain text. It has no links, because `/seal` takes no occasion from a URL.

### Close

- `h2`, one sentence to a line: the tagline, from `BRAND_COPY.tagline`.
- Outlined button: "Write a letter"

### Site description

"Write a letter to yourself about what is true today. Seal it, and open it on a date you choose."

## Sizes

| Part | Phone | From 720 px |
|---|---|---|
| `h1` | `clamp(34px, 4.7vw, 60px)`, 500, 1.02, -0.035em, `text-wrap: balance` | The same. A `<br>` shows only here, so a phone finds its own lines |
| `h2` | 30 px, 500, 1.12, -0.035em | 34 px, 1.1 |
| Tagline at the end | 30 px, 500, 1.05, -0.035em | 44 px |
| The two answers | 30 px, 500, 1.1, -0.03em | 40 px |
| `h3` and the list of things | 21 px. `h3` is 500, the list 400 | The same |
| Hero, why and question text | 19 px, `--muted` | The same |
| Step text and the example's note | 17 px, `--muted` | The same |
| Header note, facts, "You remembered", "You wrote" | 16 px, `--muted` | The same |
| Space above and below a section | 48 px | 72 px |
| Hero wax | 180 px | 230 px |
| Broken wax | 220 px at most | 330 px at most |

The `h1` token replaces the 38 px floor of spec 22, on Home only. The longer phrase needs it to fit in two lines at 390 px.

Centred text is at most 640 px wide. The reason under "Why seal a belief?" is at most 500 px.

## Layout

- **Hero:** 28 px above the wax, 28 px between the wax and the `h1`, 22 px between the other parts.
- **Gap:** three equal columns with a 40 px gap from 720 px, aligned to the middle: remembered, wax, wrote. On a phone they stack in that order, left-aligned, with the wax centred. This is the order of the Reveal.
- **Steps:** an `ol` with no markers of its own, since the numbers are in the headings. Three equal columns with a 40 px gap, one column with 28 px on a phone.
- **Why:** two equal columns with a 64 px gap, one column on a phone. The list is a `ul` with a `--line` rule between items and 14 px above and below each.

## Header note

`Header` in `src/components/shell/` gets an optional `note`, a string. It is a `p` that follows the wordmark in the markup, so a screen reader hears the name and then its meaning. It takes a full row under the wordmark and the links (`flex-basis: 100%` and `order: 1`), pulled up 8 px so it sits against the wordmark. Without a `note` the markup and the styles are unchanged. Only Home passes one.

## Pictures

| Picture | Where from |
|---|---|
| `public/wax/home-red.webp` | Already there |
| `public/wax/home-red-broken.webp` | Copy it from [assets/home-red-broken.webp](assets/home-red-broken.webp). 760 by 760, the same red wax parted along the crack in spec 22, "Breaking" |

Both are plain `<img>` elements with `alt=""`, `width` and `height` set, and `data-wax="sealed"` or `data-wax="broken"`. The words beside the broken wax already say what it shows. The broken one is below the first screen, so it has `loading="lazy"`.

The green, ochre, blue and bone pictures leave Home. Delete a file from `public/wax/` only if nothing else reads it.

## Tests and checks that change

These tests hold spec 22's Home in place. Update them to this design. Don't delete a test that guards behaviour.

| Test | What it expects today |
|---|---|
| `src/components/home/HomeScreen.test.tsx` | The exact copy, 12 strings, five waxes, one `/seal` link, the type sizes and two colours |
| `src/app/page.test.tsx` | The tagline as the `h1`, one `/seal` link, in two places |
| `src/test/landing.test.tsx` | The tagline as the `h1`, one `/seal` link |
| `src/lib/page-metadata.test.ts` | The old description (task 3) |

These must pass unchanged:

- `src/test/tagline-source.test.ts`: `home/copy.ts` still takes the tagline from `BRAND_COPY`.
- `src/components/home/home-page.test.tsx`: no drawn wax, crypto or database code, one filled button.
- `src/components/retired-demo-content.test.ts`: it refuses the phrases "example letter" and "sample letter" in a copy file, also in a comment. Call it "the example" there.
- The layout rules `S22-N1` to `S22-N8`. Home is not marked `data-fits`.
