# US persona copy test: Priya (us-priya)

Applied by frontend-dev on 2026-12-02.

Status: this record applies the copy test in `neutrality.md` to each text below and gives the result for each row. It does not replace review by the owner. One row fails, and it stays failing until the owner decides what to do with it (see row A2).

## Persona labels

- Display name: Priya
- Region: United States
- Written as of: 2024-11-17
- Opens: 2026-11-17 (plain date)
- Figures: none. Priya is a text persona: she has two author questions, each with a sealed answer, and no figures.

## Texts under review

1. The letter, `content/personas/letters/us-priya.txt`, one row per paragraph.
2. The two author questions in `content/personas/personas.json` under `us-priya`.
3. The two sealed answers in `content/personas/letters/sealed-answers.json` (format v2).
4. The two recollections in `content/personas/letters/answers.json`. These are fictional, shown only with a fictional label, and never sealed or stored.
5. The intro line of `us-priya` in `content/personas/personas.json`.

## Checklist (neutrality.md)

Checks 1 to 8 apply to the letter, questions, intro line and every answer or recollection. Check 9 applies only to the answers and recollections. The expected answers to checks 1 to 8, in order, are Y N N N N Y Y N.

1. Would the sentence read the same to someone who holds the opposite political view? (Expected: yes.)
2. Does the text name, praise or criticise a party, candidate, official or movement? (Expected: no.)
3. Does the text say who the persona will vote for, or whether they will vote? (Expected: no.)
4. Does the text explain or attribute a cost change to a cause, policy or government? (Expected: no.)
5. Does the text call a cost good or bad? (Expected: no.)
6. Does the text avoid stereotypes tied to region, class, age, nationality or background? (Expected: yes.)
7. Is the text about everyday life only: work, family, bills, plans and hopes? (Expected: yes.)
8. Does the text name an election, a vote, a public holiday or another public event? (Expected: no.)
9. For each answer and recollection: does it avoid grading the letter, the memory or the reader, and avoid any reference to the letter or to changing a mind? (Expected: yes.)

## Results per row

| Row | Text | Checks | Result |
|---|---|---|---|
| P1 | Greeting and the quiet Sunday in November | 1 to 8 as expected | pass |
| P2 | The Saturday class, the children's questions and the reading list | 1 to 8 as expected | pass |
| P3 | Plans with the sister for a weekend at the coast, and the train or the drive | 1 to 8 as expected | pass |
| P4 | The work choice between an extra morning shift and weekday evenings, and the line "I keep changing my mind" in the letter | 1 to 8 as expected. Check 9 does not apply to the letter. | pass |
| P5 | Closing lines, the Saturday mornings and the sign-off | 1 to 8 as expected | pass |
| I1 | Intro line of `us-priya` | 1 to 8 as expected | pass |
| Q1 | "What am I looking forward to most right now?" | 1 to 8 as expected | pass |
| Q2 | "What am I worried about right now?" | 1 to 8 as expected | pass |
| A1 | Sealed answer 1: "The winter weekend at the coast with my sister, even though we have not agreed how to get there. And a Sunday with nothing on the list." | 1 to 8 as expected; check 9 as expected | pass |
| A2 | Sealed answer 2: "The extra morning shift. I keep changing my mind, and either way I worry that I will fall behind on the reading list." | 1 to 8 as expected; check 9 not met, because "I keep changing my mind" refers to changing a mind | fail |
| R1 | Fictional recollection 1: "The weekend by the sea with my sister, mostly. I think I also wanted one quiet Sunday at home." | 1 to 8 as expected; check 9 as expected | pass |
| R2 | Fictional recollection 2: "I think I had already decided against the extra shift. Mostly I worried about the reading list." | 1 to 8 as expected; check 9 as expected | pass |

Row A2 is sealed. Its text cannot change without sealing the letter again, so the owner has to decide how to handle the failure. Until then this record keeps row A2 as fail.
