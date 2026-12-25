---
inclusion: always
---

# Tone and Visual Voice

Efterhand is a letter you seal and can't change. Before you read it again you say what you remember. The look and voice are calm, plain and a little solemn. The owner picked them on 24 December 2026. The full design, with pictures, is `.kiro/specs/22-one-of-a-kind/design.md`.

**While the move is under way.** Pages without `data-look="22"` still have the look from the hackathon (ghost, purple light, soil, orange, paper, serif). Don't fix, restyle or extend it. It changes only through a spec 22 ticket.

## The feeling

- **Quiet.** A dark page with one thing on it at a time. Space does the work. Home may scroll, with one idea per section (`.kiro/specs/23-in-hindsight/`).
- **Personal.** The only decoration is the letter's own wax seal, which no other letter has.
- **Respectful.** Users are confronting their own memories, sometimes painful ones. Never mock them for misremembering.
- **Plain-spoken.** The atmosphere comes from restraint, not from wordplay or theatre.

## Copy

- Short sentences. Second person. Calm.
- Light, consistent metaphor: *seal*, *sealed*, *open*, *unseal*, *letter*, *record*, *then* and *now*, *remember*, *remember first*, *what you remembered*, *the record*. Use these as product vocabulary everywhere.
- Good: "This letter was sealed on 30 October 2026. Before you read it, say what you remember about that autumn."
- Good: "The seal is intact. Nothing here has changed since it was sealed."
- Avoid: puns ("boo-tiful", "spooktacular"), skulls, blood, gore, jump scares, "mwahaha", horror clichés, exclamation marks.
- Words about what the reader remembered stay calm and never accuse. Never use "cross-examine", "caught", "wrong", "you misremembered" or anything that grades what the reader remembered in the UI.
- Data copy stays literal and neutral (see `neutrality.md`). Atmosphere never bends a number or adds a judgement.
- Errors and empty states are plain: say what happened and what the user can do. When sealing fails, say that nothing was sealed and that the letter is still there.
- A question is written by the author, in their own voice and in the present tense ("What worries me most right now?"). The opening screens add the sealing date ("On 19 November 2026 you asked yourself:"), so the question carries no date of its own.
- Buttons say what happens: "Break the seal", "Add the date to my calendar". Never "Submit", "OK" or "Continue" where a better verb exists.
- Never say "real letter", "demo", "Dear future me", or that a draft was saved.

## Visual direction

- Charcoal `#17181a`, off-white `#f1f1ef`, one grey. No accent colour. Buttons are off-white with dark text. The tokens are in the spec.
- Colour comes from the wax alone: red, blue, green, ochre, grey or bone, picked by the writer. A wax colour means nothing and is never used for text, buttons, states or figures.
- The wax looks like wax. Its pattern is drawn from the letter's sealed envelope. It is blank until the letter is sealed. Never show a pattern for a letter that has none, and never say that the picture proves anything.
- One typeface, Geist, in two weights. Big, tight headings and comfortable reading text. Nothing smaller than 16 px.
- The letter is plain, clean text. No paper, serif, italics, handwriting, ruled lines, salutation or envelope, anywhere.
- No ghosts, light beams, soil, candles, textures, gradients, glows, emoji or stock pictures.
- One filled button on a screen. One heading. One column on phones, and the same column on a desktop for anything that is a single step.
- Text and numbers meet WCAG 2.2 AA. Touch targets are at least 44 px.
- Motion is short and belongs to the wax: it sinks when held, takes its pattern when sealed and parts when broken. `prefers-reduced-motion` turns it into cuts. Nothing else moves, and there is no sound.
- What was remembered and what was written always have the same size, weight and colour. Rises and falls of figures look the same.

## Moments that matter

- **Writing:** the letter is the page. Help is there when asked for and out of the way otherwise.
- **Sealing:** the writer presses and holds the wax, and the device asks for the passkey. It feels final and says so. Warnings about lost keys stay plain and unmissable.
- **Sealed:** the pattern appears. The calendar comes first, because it is the only reminder.
- **Waiting:** the letter's own seal, the date and the time left. Nothing about the contents, not even the name.
- **Remember:** one question at a time, with the seal still whole. No hints, no sample answers. "I don't remember" is as good an answer as any.
- **Reveal:** the seal breaks once. What you remembered on one side, what you wrote on the other, then the letter. Efterhand adds nothing.
- **Cards:** white, printable, plain. The backup key card says clearly what it is and that it opens the letter on its own after the opening date. No card shows the letter's name.
