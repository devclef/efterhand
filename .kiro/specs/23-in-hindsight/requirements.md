# Requirements: 23 In hindsight

Home explains itself. A visitor learns what the name means, what Efterhand does and why they would use it, before they are asked to write.

Read this file for what must hold, [design.md](design.md) for how, and [tasks.md](tasks.md) for the work. The pictures in [mockups/](mockups/) are the target. Where a picture and the text disagree, the text wins.

![Home](mockups/home.png)

## Why

The Home of spec 22 is calm and good-looking, but a new visitor can't tell what it is for:

1. The name is never explained.
2. It doesn't say that you write to yourself, or that you choose when the letter opens.
3. Remembering first, the one new idea in the product, gets half a sentence.
4. Nothing says why anyone would do this, or what they might write about.
5. "No account" and "We cannot read it" are missing, and a sentence about seals takes their place.

## What the owner decided

On 25 December 2026 the owner picked concept B, "Show the gap", with the line about the name from concept A.

1. Home may scroll. It keeps one idea per section and everything else in spec 22's look.
2. The headline is "Read what you believed, in hindsight." The tagline stays the brand line and closes the page.
3. Home shows one invented exchange, labelled as an example. It is text on a page. It is not a letter, can't be opened and links nowhere. This does not bring back the demos.

This replaces Requirement 3.1 of spec 22 and the "Home" screen in its design. The rest of spec 22 holds, Requirements 1, 3.2 and 3.3 included.

## Requirement 1: The name

1. Home SHALL explain the name directly under the wordmark, in its header.
2. The explanation SHALL quote the Swedish phrase as "i efterhand" and translate it as "in hindsight". The bare word can also mean "gradually", so no copy SHALL say that "efterhand" alone means "in hindsight". It SHALL NOT be translated as "afterthought", which in English means something minor added late.
3. Other pages SHALL keep their header as it is.

## Requirement 2: What it is

1. The first screen SHALL say, without scrolling at 1280 by 800 and at 390 by 844, that you write a letter to yourself, that you seal it, and that it opens on a date you choose. The filled button SHALL be in view there too.
2. The first screen SHALL say that a letter is sealed for at least 3 months, that there is no account and that Efterhand cannot read it.
3. There SHALL be one filled button, "Write a letter". The same link MAY appear once more at the end as an outlined button.

## Requirement 3: The gap

1. Home SHALL show one question with what was remembered beside what was written, and the broken wax between them, as the Reveal does.
2. The two answers SHALL have the same size, weight and colour. Nothing SHALL compare, grade or explain them.
3. The words "An example" SHALL be visible with it.
4. The example SHALL be about everyday life, with no name, place, figure, price or date, and nothing political.

## Requirement 4: How and why

1. Home SHALL explain the product in three steps: write and seal, let time pass, remember and then read.
2. Home SHALL say why someone would seal a belief, and name four things to write about. They follow the existing occasions.
3. No sentence SHALL promise a result, name a study or state a number about memory.

## Requirement 5: As light as before

1. Home SHALL need no JavaScript to show or to use. It has no client component, no drawn wax and no crypto, API or database import.
2. Nothing on Home SHALL move, and nothing SHALL shift while pictures load.
3. Home SHALL have one `h1`, an `h2` for each section, and headings in order.

## Requirement 6: The same story elsewhere

1. The site description, used by search engines and link previews, SHALL say what the product is in the words of Home.
2. The README SHALL explain the name as Home does.
3. The sharing picture SHALL keep the tagline.

## Out of scope

- The other screens, `/how-it-is-sealed` included.
- Links from the list of things to write about into `/seal`.
- Quotes from users, counts, animation, video, a theme switch or more languages.
- Analytics or tests on visitors.
- What happens to letters if Efterhand closes.
