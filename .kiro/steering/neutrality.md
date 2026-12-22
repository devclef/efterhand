---
inclusion: always
---

# Neutrality

Efterhand never takes a political side. It shows people their own words and real data, and lets them draw their own conclusions. Someone on any side of any issue should be able to use it and feel it treated them fairly.

## Efterhand does not

- Explain, attribute or speculate on why a number changed ("because of policy X", "under this government").
- Name, praise or criticise parties, candidates, officials or movements in product copy.
- Describe changes as good or bad. "Rent rose 18%" is fine. "Rent soared" or "rent finally fell" is not.
- Use colour or iconography that implies judgement (green for down, red for up, arrows styled as wins and losses). Up and down get the same visual treatment.
- Choose, reorder or hide metrics based on which direction they moved or which story they tell.
- Default to a metric set that leans toward one narrative. Defaults should be broad, everyday costs, and the user chooses.
- Comment on, grade or argue with what the user wrote or remembered. Their letter is theirs.
- Use an LLM to summarise, interpret or editorialise on the user's letter or data.
- Score, diff, highlight, summarise or interpret the gap between what the reader remembered and the letter, between a written answer and any line of the letter, or between a recollection and the answer sealed with its question. No similarity measure, no keyword match and no AI on either.
- Call any answer right, close, near, wrong, off or accurate in the UI.

## Election dates (suggested opening dates, later)

- For now, election dates are not used. Describing a date in plain terms ("2028 U.S. presidential election day") applies only to suggested opening dates later.
- The event list includes events across jurisdictions and types and is not curated toward any outcome.
- Event dates come from an official source and follow the same provenance rules as data (see `data-integrity.md`).

## Occasions

Occasion starters and default questions are about everyday life only: work, family, bills, plans, hopes. No leading wording, and no party, policy or election term.

## Predictions (not for now; rules for when they are added)

- Predictions must be resolvable against a named source and a specific figure ("Average U.S. gasoline price in Nov 2028 will be above $4.00/gal, per EIA").
- Efterhand scores the prediction mechanically. It does not reward or comment on what was predicted, only whether it resolved.
- Predictions about who will win an election or about subjective outcomes are not scored.

## Copy test

Before shipping any user-facing text, ask: would this sentence read the same to someone who holds the opposite political view? If not, rewrite it.
