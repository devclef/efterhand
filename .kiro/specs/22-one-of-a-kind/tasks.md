# Tasks: 22 One of a kind

Each task is one GitHub issue and one pull request by one role. The issue holds the scope and the acceptance criteria. This page is the map.

Every task also depends on #116, which closes when this spec merges. After that no task needs a person. The dispatcher takes the lowest-numbered issue whose dependencies are closed.

| Task | Issue | What | Role | Depends on tasks |
|---|---|---|---|---|
| 1 | #117 | Add the new look's font and tokens beside the old ones | platform-dev |  |
| 2 | #118 | Teach the layout check the new look | platform-dev |  |
| 3 | #119 | Draw each letter's wax seal from its hash | frontend-dev |  |
| 4 | #120 | Build the shared pieces of the new look | frontend-dev | 1 |
| 5 | #121 | Add seal format 3 with a letter name and a wax colour | crypto-dev |  |
| 6 | #122 | Let one passkey seal many letters and find its shelf | crypto-dev | 1 |
| 7 | #123 | Store the wax colour and the shelf entry with a sealed letter | crypto-dev | 5 |
| 8 | #124 | List a shelf's letters for its token | crypto-dev | 7 |
| 9 | #125 | Build the new home page | frontend-dev | 2, 3, 4 |
| 10 | #126 | Build the Letter screen | frontend-dev | 4 |
| 11 | #127 | Build Questions and Numbers and put the new writing steps on /seal | frontend-dev | 2, 10 |
| 12 | #128 | Seal with a name, a wax colour and a passkey the writer already has | frontend-dev | 6, 7, 11 |
| 13 | #129 | Build the Seal and Confirm screens | frontend-dev | 3, 12 |
| 14 | #130 | Build the "Nothing was sealed" and backup key screens | frontend-dev | 13 |
| 15 | #131 | Redraw the letter card and the backup key card | frontend-dev | 3, 4 |
| 16 | #132 | Build the Sealed screen | frontend-dev | 13, 15 |
| 17 | #133 | Build Your letters | frontend-dev | 2, 3, 4, 6, 8 |
| 18 | #134 | Build Open a letter | frontend-dev | 2, 4 |
| 19 | #135 | Move Still sealed and Unlock to the new look | frontend-dev | 2, 3, 4, 7 |
| 20 | #136 | Move Remember to the new look | frontend-dev | 19 |
| 21 | #137 | Build the Reveal: remembered, written, and the letter | frontend-dev | 20 |
| 22 | #138 | Move the figures in the Reveal to the new look | frontend-dev | 21 |
| 23 | #139 | Rebuild How it is sealed | frontend-dev | 2, 3, 4, 8, 12 |
| 24 | #140 | Move the error pages, icons and sharing picture to the new look | frontend-dev | 2, 3, 4 |
| 25 | #141 | Delete the old look's components | frontend-dev | 9 to 24 |
| 26 | #142 | Delete the old look's checks, tokens and fonts | platform-dev | 25 |
| 27 | #143 | Accept only format 3 for new letters | crypto-dev | 25 |
| 28 | #144 | Walk the whole product and report | platform-dev | 26, 27, 29, and #170 and #171 of [spec 23](../23-in-hindsight/tasks.md) |
| 29 | #145 | Delete the old font files | frontend-dev | 26 |

```mermaid
flowchart LR
  subgraph Base
    t1["1 Tokens"] --> t4["4 Shared pieces"]
    t2["2 Layout check"]
    t3["3 Wax"]
  end
  subgraph Storage["Storage and crypto"]
    t5["5 Format 3"] --> t7["7 Tables"] --> t8["8 Shelf route"]
    t6["6 Passkey and shelf"]
  end
  t1 --> t6
  t4 --> t9["9 Home"]
  t4 --> t10["10 Letter"] --> t11["11 Questions"] --> t12["12 Seal logic"] --> t13["13 Seal"] --> t14["14 Failures"]
  t6 --> t12
  t7 --> t12
  t3 --> t15["15 Cards"] --> t16["16 Sealed"]
  t13 --> t16
  t8 --> t17["17 Your letters"]
  t4 --> t18["18 Open a letter"]
  t7 --> t19["19 Still sealed, Unlock"] --> t20["20 Remember"] --> t21["21 Reveal"] --> t22["22 Numbers"]
  t12 --> t23["23 How it is sealed"]
  t4 --> t24["24 Errors, icons"]
  t14 --> t25["25 Delete old look"]
  t16 --> t25
  t17 --> t25
  t18 --> t25
  t22 --> t25
  t23 --> t25
  t24 --> t25
  t9 --> t25
  t25 --> t26["26 Delete old checks"] --> t29["29 Delete old fonts"] --> t28["28 Walk and report"]
  t25 --> t27["27 Format 3 only"] --> t28
```

## Tasks 5, 6 and 7 are permanent

They write things that can never be changed after the first letter uses them: a sealed format, the strings that derive keys, and append-only tables. The loop reviews and merges them like any other task. The reviewer compares every string, field order, byte length, trigger and grant with `design.md`, and any difference is a blocker. They become permanent in production only with a `v*` release, so a mistake found before task 28 can still be fixed.

## Releasing

`main` has a mix of the old and the new look from task 9 until task 26. Don't cut a `v*` release until task 28 is done.

## Rules for every task

- Stay inside the paths in the issue. If something outside them is needed, say so in the pull request and stop.
- Copy in quotation marks in `design.md` is final. Other words follow `tone.md` and `neutrality.md`.
- Reuse the tested logic modules listed in `design.md` "Code layout". Replace views, not rules.
- When you delete a test, name it in the pull request and say why it only described the old look.
- Use the hooks in `design.md` "Check hooks and new layout rules" exactly.
