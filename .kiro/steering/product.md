---
inclusion: always
---

# Product: Efterhand

Efterhand seals what you believe now, in any part of life: goals for the year, a worry at work, family, a decision. You open it on the date you chose, and before you read it you write what you remember. Prices are one example of a receipt, never a requirement.

The name is from the Swedish *i efterhand*: "in hindsight". Always explain it with the whole phrase, because the bare word can also mean "gradually". Never translate it as "afterthought". The model is the wax seal: the plis cachetés the French Académie des sciences has kept since 1735, sealed envelopes that prove what someone knew, and when. A classroom time capsule, a letter to your future self that a teacher mails back years later, works the same way.

The code began as Revenant, a hackathon project. That repository is frozen. Efterhand is the product from here on, and its own installation starts with an empty database. Where this repository still says "Revenant" in user-facing text, that is a leftover to remove. A few stored and cryptographic identifiers keep the old name on purpose; see "Frozen identifiers" in `crypto.md`.

## Owner decisions (issue 4)

- **Host:** `efterhand.com`, with an exact-host RP ID (`RP_ID` equals the host). It appears only as the Helm chart's defaults (issue 27) and in the README (issue 30). Never write a host name into application source, tests or copy: there the host comes from `RP_ID` and `APP_ORIGIN`.
- **Look:** the quiet charcoal look with one-of-a-kind wax seals in `.kiro/specs/22-one-of-a-kind/`, picked by the owner on 24 December 2026. It replaces the earlier decision to keep the ghost, the ceremony and the purple palette.
- **Tagline:** "Memory drifts with time. A sealed letter doesn't." It closes Home and is on the sharing picture. Home's headline is "Read what you believed, in hindsight." The description is "Write a letter to yourself about what is true today. Seal it, and open it on a date you choose." The owner picked both on 25 December 2026 (`.kiro/specs/23-in-hindsight/`). The eyebrow "The wax seal, resurrected." goes.
- **Regions and data:** United States and European Union, English only. Sweden is out of scope and no new series are planned; figures stay a small optional extra.

## The problem

Memory rewrites itself. Every time you recall something, you edit it a little, and you can't cross-examine your own past: the only witness is a memory that has already been rewritten.

## What's new

The one thing no wax seal could do: Efterhand makes you remember first, before you read. The gap between what you remembered and the record is the product, and Efterhand never says what it means. A letter may hold any part of life. Official figures are one kind of receipt, and a letter does not need them.

## Core loop

1. **Write.** The user names a letter and writes it to their future self. The name is sealed too. They may start from an Occasion (the year ahead, work, family, a decision, or blank), which offers a letter starter and one question, with more to ask another. The author can edit or remove questions, up to three. Each question is written in the author's own voice and present tense, and is answered when writing. A question can't be sealed without an answer.
2. **Add a receipt (optional).** The user may add data that matters to them. A letter needs at least one question or one official figure:
   - Public figures from official sources (fuel, groceries, rent, etc.) for a chosen region.
   - Personal numbers only they know (their own rent, commute cost). These are labelled as self-reported.
3. **Press the seal.** Choose an opening date at least 3 months away and lock the letter with a passkey. Everything needed to open the letter goes inside it: the letter, the figures with their sources, the recall questions and the author's answer to each. The letter does not rely on any data source or app feature still existing when it opens. The user picks one of six wax colours, holds the wax to press it, and locks the letter with their Efterhand passkey (fingerprint, face or device PIN). A backup key is on by default. The pattern in the wax is drawn from the sealed letter.
4. **Keep.** The letter is on the user's shelf: "Your letters" lists every letter sealed with their Efterhand passkey, after one passkey prompt. They also get an `.ics` calendar file for the opening date and a letter card with a QR code.
5. **Wait.** Sealed contents are immutable and hidden, including from the author. Opening the letter before its date shows only its seal, the date and the time left.
6. **Remember.** After the opening date, the user picks the letter under Your letters, or scans the QR code, and unlocks with their passkey or backup key. Efterhand asks the sealed questions *before* showing anything: for each question the user wrote, they write what they think they answered. Then come the questions about the figures. What they remembered is recorded before anything sealed is shown.
7. **See the receipts.** Efterhand shows, in order:
   - Each of their own questions, with what they remembered just now beside what they wrote on the sealing day, with no comment on the difference. What they remembered about the figures sits with the figures.
   - What they actually wrote (then), in full.
   - The numbers then vs now, with the plain change between them. This appears only when the letter holds figures. The order is always the questions, then the letter in full, then the figures. A letter with no figures ends on the letter.

The gap between memory and record is the product. Efterhand does not interpret that gap for the user.

## Non-negotiables

- **Data integrity.** See `data-integrity.md`. Every number has a source, period, unit and region. Nothing is invented or estimated. Sealed data never changes.
- **Neutrality.** See `neutrality.md`. Efterhand never takes a political side. It only shows people their own words and real data.
- **Tone.** See `tone.md`. A quiet dark page, one wax seal, and the user's own words. Never cheesy.
- **Privacy.** The operator cannot read letters, personal numbers or recall answers. See `tech.md` and `crypto.md`.

## Out of scope (unless decided otherwise)

- Commentary, analysis or explanation of why numbers changed.
- Social feeds, public letters, or comparing users against each other.
- Editing a letter after it is sealed.
- User accounts. The Efterhand passkey locks letters and finds its own shelf. The server doesn't know who anyone is, and there is no email, password, profile or recovery.

## Decisions

- **Regions:** United States and European Union. Sweden is not built, and a test (`src/lib/figures/sweden-guard.test.ts`) keeps it out.
- **No predictions for now.** Users can't make scored predictions yet. The rules in `neutrality.md` apply if they are added later.
- **No wages for now.** No wage statistics and no "hours of work". The reveal shows figures then vs now and the change between them. Hours of work may come back later.
- **Data sources and recall questions are tuned later.** Start with a small set of series that are easy to fetch, then refine.
- **Opening date is fixed at sealing.** It opens at 00:00 in the user's timezone at sealing, stored as a UTC `opens_at`. Real letters must open at least 3 months after sealing.
- **No public events as openings for now.** Later, upcoming elections may be suggested as dates. A suggestion only fills in a plain date; the letter never follows an event if it moves.
- **Regions and currencies:** US in USD, EU in EUR (EU-wide averages wherever an official source publishes one). No currency conversion.
- **Language:** English only.
- **Letter content:** plain text only, at most 5,000 characters.
- **Hosting:** the owner's self-hosted RKE2 cluster, internet-facing with Let's Encrypt HTTPS, deployed by the owner's own Fleet GitOps repo. This repo provides the Helm chart (with Postgres included) and the image on GHCR (see `deploy.md`). Per-client limits on the letter and openings routes keep one visitor from using up the service. Other spam protection is handled later.
- **Remember step :** the questions the author wrote for their future self (up to three, sealed as written with the author's answer to each), then fixed questions generated from the figures the user tracked, if any ("What do you think a gallon of gas cost then?"). AI-generated questions based on the letter text are a later idea and must still follow `neutrality.md`.
- **Unlocking:** a passkey using the WebAuthn PRF extension, unlocked with fingerprint, face or device PIN. One Efterhand passkey is reused for all of a person's letters, and each letter still has its own key. Letters sealed before spec 22 each have their own passkey. A backup key is a second way in. It is on by default and optional when the passkey works. Skipping it needs an explicit confirmation that a lost passkey means a lost letter. If the user's passkey can't produce a PRF key at sealing, the backup key becomes required. The author may also seal with the backup key only, before any passkey prompt, on `/seal`. That letter has no passkey wrap and opens only with its backup key.
- **Opening on another device:** passkeys may not move between ecosystems (for example from iCloud to an Android phone). The sealing screen explains this in plain words: open on a device that has the passkey, use a computer's "use a phone" option, or use the backup key.
- **Server time lock:** unchanged. Neither the passkey nor the backup key can open a letter before its opening date.
- **Where letters live:** on Efterhand's server, encrypted. They can't be read without the passkey or backup key and before the opening date. Nothing about a letter is kept on the device: no drafts, no list, no names.
- **Your letters:** a list found with the passkey alone. Efterhand can see which letters share a passkey, not whose they are, and not their names. Letters sealed with a backup key only, or before spec 22, are not on it.
- **Letter card:** a QR code that is just a link with the letter's random ID. It contains no key. Before the opening date it shows "still sealed" and a countdown. After, it leads to unlock, recall and reveal.
- **Backup key card:** a separate download. It is the only place the backup key exists. It also carries the letter link, so after the opening date the card alone opens the letter. The card says to keep it like a house key.
- **Calendar file:** an `.ics` file with the opening date and the same link, generated at sealing.
- **Domain:** `efterhand.com`. Passkeys are bound to the host a letter was sealed on. If the site moves to a different host later, letters sealed on the old one can only be opened there or with their backup key. Real sealing is on at this host, so it must not change. It is never written into application source.
- **Dependence on the server:** opening a letter requires the Efterhand server, which holds the time-lock secret. Accepted for now; see `tech.md`.
- **Real sealing (`/seal`):** this is the product and the only way to seal a letter. The `REAL_SEALING` flag that gated it is being removed (issues 25, 41, 42); do not add new reads of it. The flow is Letter, Questions, Seal, then Sealed. Every flow must work for a letter sealed for months or years: no countdown in seconds, no demo wording, no demo passkey name.
- **Delivery:** no email or post for now. The calendar file is the only reminder. Your letters and the letter card are the ways back.

## The demos are being removed

The code was built for hackathon judges and has two demos: example (persona) letters at `/demo` and `/demo/personas/*`, and a 30-second rehearsal at `/demo/live` with a simulated passkey. Efterhand is a production installation, so both go, with the published demo key, the persona sealing script, the demo tables and the `REAL_SEALING` flag (issue 38; the removal tickets are 39, 32, 25, 41 and 42).

Home shows one invented question with two short answers, labelled "An example" (spec 23). It is text on the page, not a letter, and the one exception to this section.

Until those tickets land the code still contains them. Meanwhile:

- Do not add to, fix, relabel or restyle demo code. A ticket either deletes it as it says, or leaves it alone.
- Nothing new may depend on a demo module, route, table, key or the simulated passkey, and the real path (`/seal`, `/l/[id]`, the real API routes) must never reach one.
- Code, comments and copy that say "judge" or "demo" describe what is being removed. They are not requirements.

## Open product questions

- What happens to letters if Efterhand shuts down. The owner decides later. Add no promise about it to the product.
- Delivery method for opened letters (email, physical mail, other).
- Full metric list per region and final recall question wording.
- Whether to bring back wages and hours of work.
- Maximum sealing period for real letters.
- Database backups (not in the chart for now).
