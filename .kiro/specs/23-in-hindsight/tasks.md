# Tasks: 23 In hindsight

Each task is one GitHub issue and one pull request by one role. The issue holds the scope and the acceptance criteria. This page is the map.

Every task also depends on #168, which closes when this spec merges. After that no task needs a person.

| Task | Issue | What | Role | Depends on tasks |
|---|---|---|---|---|
| 1 | #169 | Give the header room for a line under the wordmark | frontend-dev |  |
| 2 | #170 | Rebuild Home so it explains itself | frontend-dev | 1 |
| 3 | #171 | Use Home's words in the site description and the README | platform-dev | 2 |

## Beside spec 22

Spec 22 is still being built. These tasks need only its Home and its shared pieces, tasks 4 and 9, which are done. They can run at any point between the others.

- Spec 22's task 25 (#141) deletes the old landing components. Nothing here uses them.
- The dispatcher takes the lowest-numbered ready issue, so spec 22's open tickets normally go first.
- Spec 22's last task (#144), the walk through the whole product, waits for tasks 2 and 3, so it checks this Home.
- Spec 22's rule on releases holds: don't cut a `v*` release until its task 28 (#144) is done.

## Rules for every task

- Stay inside the paths in the issue. If something outside them is needed, say so in the pull request and stop.
- Copy in quotation marks in `design.md` is final.
- When you change a test, say in the pull request which line of the old Home it described.
