# Requirements: 22 One of a kind

The long-term look and flow of Efterhand. The owner picked it from three rounds of mockups on 24 December 2026. It replaces the look and the screens that came from the hackathon project.

Read this file for what must hold, [design.md](design.md) for how, and [tasks.md](tasks.md) for the work. The pictures in [mockups/](mockups/) are the target. Where a picture and the text disagree, the text wins.

![Home](mockups/home.png)

## What the owner decided

1. A quiet charcoal page with one thing on it at a time. No ghost, no purple, no soil, no paper, no serif, no envelope.
2. The wax seal stays and becomes the one object in the product. The writer picks one of six wax colours. The pattern comes from the letter.
3. The letter is plain, clean text. It never looks like stationery.
4. Letters are stored by Efterhand. They can't be read without the writer's passkey (or the backup key) **and** the opening date having passed. Nothing about a letter is kept on the device.
5. What happens if Efterhand shuts down is decided later. This spec says nothing about it and adds no promise.

## Words used here

| Word | Meaning |
|---|---|
| Wax | The seal as a picture. It has three states: blank, pressed (a plain recess) and sealed (with the letter's pattern). |
| Pattern | The motif, bead ring and outline drawn from the letter's envelope hash. |
| Efterhand passkey | One passkey a person reuses for all their letters. New in this spec. |
| Shelf | The list of letters sealed with one Efterhand passkey. Stored by Efterhand, found only with that passkey. |
| Name | What the writer calls the letter. Encrypted, always. |

## Requirement 1: One look

1. Every page SHALL use the tokens in design.md "Look". The page is charcoal in light and dark system themes alike.
2. Text SHALL be set in Geist, self-hosted. No other typeface is loaded once the last page has moved.
3. No page SHALL show a ghost, soil, purple light, an orange accent, paper, an envelope drawing or a serif.
4. Each screen SHALL have one `h1` and at most one filled button.
5. Text and controls SHALL meet WCAG 2.2 AA contrast. Touch targets SHALL be at least 44 by 44 px. Focus SHALL be visible on every control.
6. No page SHALL scroll sideways at 320 px or wider. On a phone the screens marked "fits" in design.md SHALL show their filled button without scrolling at 390 by 844.
7. With `prefers-reduced-motion: reduce`, nothing SHALL move or fade. Every state is still reached and still readable.
8. The Calm, Skip and sound controls SHALL be gone. Nothing in the new look plays by itself for longer than one second, and nothing makes a sound.

## Requirement 2: The wax

1. WHEN a letter's envelope hash is known, the wax SHALL show the pattern drawn from that hash, in the letter's wax colour.
2. The same hash and colour SHALL give the same picture on every device and in every release.
3. BEFORE a letter is sealed, the wax SHALL be blank. No screen shows a pattern for a letter that has none yet.
4. Letters sealed before this spec have no wax colour. They SHALL show red.
5. Copy SHALL say only that the pattern is drawn from the sealed letter. It SHALL never say that the picture proves or verifies anything.
6. A wax colour SHALL carry no meaning. No screen explains, ranks or filters by colour.

## Requirement 3: Home

Spec 23 replaces point 1. See [23-in-hindsight](../23-in-hindsight/requirements.md).

1. Home SHALL say what Efterhand is in one headline and one paragraph, with one filled button, "Write a letter".
2. Home SHALL link to "Your letters", "Open a letter" and "How it is sealed".
3. Nothing on the site SHALL say "Seal a real letter", "real letter" or "demo". The `DEMO` chip SHALL be gone from every page.

## Requirement 4: Write

1. The writer SHALL give the letter a name, up to 60 characters. An empty name becomes "Letter of {sealing day}".
2. The letter SHALL be plain text, up to 5,000 characters.
3. "Give me a prompt" SHALL offer the five existing occasions. Choosing one fills in its starter only when the letter is empty, and offers its question on the next step.
4. The writer SHALL add one to three questions, each with an answer, or at least one official figure. This is the existing rule.
5. The writer MAY add official figures and numbers of their own. The existing limits and labels hold (`data-integrity.md`).
6. Nothing typed SHALL be stored on the device or sent to Efterhand before sealing. No screen says "Draft saved".
7. WHILE something is typed and not sealed, leaving by any link, the wordmark included, SHALL ask first.

## Requirement 5: Seal

1. The writer SHALL pick the opening date with later and sooner steps, or type any allowed date. The full date is always shown. The first step is the first date the existing three-month rule allows.
2. The writer SHALL pick one of six wax colours. Red is picked at the start.
3. The writer SHALL press and hold the wax to seal. A short press SHALL do nothing. A keyboard or assistive technology SHALL seal with one activation.
4. A first-time writer SHALL make an Efterhand passkey and confirm it (two prompts). A returning writer SHALL choose "I already have an Efterhand passkey" and use it (one prompt).
5. The passkey prompt SHALL start from the release of the press, and never by itself.
6. A backup key SHALL be on by default. WHEN the writer turns it off, a second box, "I understand that a lost passkey means a lost letter", SHALL appear and SHALL be ticked before the wax can be pressed.
7. IF the passkey can't lock the letter, THEN the writer SHALL be told in plain words and SHALL be offered the backup key only.
8. WHEN the letter is stored, the pattern SHALL appear in the wax. Before that, no screen says or shows that the letter is sealed.
9. IF anything fails or is cancelled, THEN the screen SHALL say that nothing was sealed, and everything typed SHALL still be there.
10. After sealing, nothing SHALL offer to change the letter, its name, its date or its colour.

## Requirement 6: Sealed

1. The first action SHALL be "Add the date to my calendar". The screen says that the calendar is the only reminder.
2. The backup key, when there is one, and the letter card SHALL be one press away.
3. IF a backup key was made, THEN "Done" SHALL be held until the writer says they saved it. This is the existing rule.
4. IF the letter was sealed with a backup key only, THEN the screen SHALL say that it won't show under Your letters, and that the card is the way back to it.

## Requirement 7: Your letters

1. `/letters` SHALL list the letters of one Efterhand passkey, after one passkey prompt.
2. The server SHALL return the list only for a valid shelf token, which only the passkey can produce. An unknown token SHALL get an empty list, with nothing to tell it from a passkey with no letters.
3. Each letter SHALL show its wax, its name and its opening date. Names SHALL be decrypted in the browser.
4. Letters that can be opened SHALL come first.
5. The list, the token and the names SHALL live in memory only. Reloading asks for the passkey again.
6. Letters sealed before this spec, and letters sealed with a backup key only, are not on a shelf. The empty state SHALL say so and point to "Open a letter".

## Requirement 8: Open a letter

1. `/open` SHALL accept a pasted letter link, a backup key link or a bare letter ID, and go to the letter.
2. A backup key in a pasted link SHALL stay in the URL fragment and SHALL never be sent to the server.
3. An unknown or malformed link SHALL show "No letter here" with a way to try again, and SHALL answer HTTP 404 for `/l/[id]`.

## Requirement 9: Still sealed

1. Before the opening date, the letter page SHALL show the letter's own wax, the opening date, the time left and "Add the date to my calendar". It SHALL show nothing else about the letter, and not its name.

## Requirement 10: Unlock and remember

1. After the opening date the page SHALL offer the passkey, the backup key or both, as the letter allows.
2. One question SHALL be shown at a time, with the wax still whole. No hint, count of words or sample answer is shown.
3. "I don't remember" SHALL always be available and SHALL look like a normal answer.
4. What was remembered SHALL be stored, encrypted, before anything sealed is shown. This is the existing rule.
5. The last question's button SHALL be "Break the seal".

## Requirement 11: Reveal

1. The seal SHALL break once, when the record is stored.
2. For each question, what was remembered SHALL be beside what was written, in the same size and weight. No screen compares, scores, colours or comments on the two.
3. The letter SHALL follow in full, as plain text, with its sealing date.
4. Figures SHALL follow the letter, when there are any, with source, period, unit, region, the change and its formula, as now. Rises and falls look the same.
5. "Save a copy" SHALL save a plain text file made in the browser. "Write another" SHALL start a new letter.

## Requirement 12: Privacy

1. The operator SHALL NOT be able to read a letter, its name, its questions, its answers, its numbers or what was remembered.
2. The operator CAN see: when a letter was sealed and opens, its wax colour, its envelope hash, and which letters share a shelf. "How it is sealed" SHALL say so.
3. A copy of the database SHALL NOT let anyone list a shelf: only a hash of the token is stored.
4. No token, key, name or typed text SHALL reach a log, a URL sent to the server, or an error message.

## Requirement 13: Old letters keep opening

1. Letters in formats 1 and 2 SHALL open with their own passkey or backup key, as before.
2. No stored letter, applied migration, golden vector or frozen identifier SHALL change.

## Requirement 14: The way there

1. Every task SHALL leave `main` green and every page working. Pages move one at a time.
2. The owner SHOULD NOT put a build in production between tasks 9 and 28, because the site would mix two looks.
3. WHEN the last page has moved, the old look's code, fonts, checks and tests SHALL be deleted.

## Out of scope

- What happens to letters if Efterhand closes.
- Accounts, email, notifications, sharing or public letters.
- Renaming, recolouring, moving or deleting a sealed letter.
- Adding old letters or backup-key-only letters to a shelf.
- New data series, regions or languages.
- A light theme.
