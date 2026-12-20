import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import revenant_dispatch as d  # noqa: E402
import spec_sync as s  # noqa: E402

ROOT = Path(__file__).resolve().parents[3]


class Parse(unittest.TestCase):
    def test_skeleton_spec(self):
        tasks = s.parse_tasks("01-skeleton", (ROOT / ".kiro/specs/01-skeleton/tasks.md").read_text())
        self.assertEqual([t.number for t in tasks], list(range(1, 11)))
        self.assertEqual(tasks[0].title, "Scaffold the Next.js app with a placeholder landing page")
        self.assertEqual(tasks[0].depends, [])
        self.assertEqual(tasks[5].depends, [4, 5])
        self.assertEqual(tasks[8].agent, "frontend-dev")
        self.assertIn("Acceptance:", tasks[1].detail)


class Plan(unittest.TestCase):
    def test_marks_by_title_then_creates_rest(self):
        tasks = s.parse_tasks("01-skeleton", (ROOT / ".kiro/specs/01-skeleton/tasks.md").read_text())
        existing = [{"number": 1, "title": tasks[0].issue_title, "body": "old body"}]
        actions = s.plan(tasks, existing)
        self.assertEqual(actions[0][0], "mark")
        self.assertEqual([a for a, *_ in actions[1:]], ["create"] * 9)

    def test_marker_makes_it_idempotent(self):
        tasks = s.parse_tasks("01-skeleton", (ROOT / ".kiro/specs/01-skeleton/tasks.md").read_text())
        existing = [{"number": 10 + t.number, "title": t.issue_title,
                     "body": f"<!-- spec-task: {t.key} -->"} for t in tasks]
        self.assertEqual(s.plan(tasks, existing), [])

    def test_body_dependencies_parse_for_dispatcher(self):
        t = s.Task("01-skeleton", 6, "x", "platform-dev", [4, 5], "detail")
        self.assertEqual(d.parse_dependencies(s.issue_body(t, [5, 6])), [5, 6])
        self.assertEqual(d.parse_dependencies(s.issue_body(t, [])), [])

    def test_body_has_no_validation_section(self):
        t = s.Task("01-skeleton", 6, "x", "platform-dev", [], "detail")
        body = s.issue_body(t, [])
        self.assertNotIn("## Validation", body)
        self.assertIn("## Task\n\ndetail", body)
        self.assertIn(f"<!-- spec-task: {t.key} -->", body)


class Checks(unittest.TestCase):
    def test_check_state(self):
        self.assertEqual(d.check_state([]), "pending")
        self.assertEqual(d.check_state([{"status": "in_progress"}]), "pending")
        old = {"status": "completed", "conclusion": "failure", "started_at": "1"}
        new = {"status": "completed", "conclusion": "success", "started_at": "2"}
        self.assertEqual(d.check_state([old, new]), "success")



class Tick(unittest.TestCase):
    def test_ticks_only_done_tasks_and_never_unticks(self):
        text = "- [ ] 1. A\n  - Agent: `x`\n- [x] 2. B\n- [ ] 3. C\n"
        self.assertEqual(s.tick_text(text, {1, 2}), "- [x] 1. A\n  - Agent: `x`\n- [x] 2. B\n- [ ] 3. C\n")
        self.assertEqual(s.tick_text(text, set()), text)

    def test_only_completed_issues_count(self):
        body = "<!-- spec-task: a/1 -->"
        issues = [
            {"state": "closed", "state_reason": "completed", "body": body},
            {"state": "closed", "state_reason": "not_planned", "body": "<!-- spec-task: a/2 -->"},
            {"state": "open", "state_reason": None, "body": "<!-- spec-task: a/3 -->"},
            {"state": "closed", "state_reason": "completed", "body": "no marker"},
        ]
        self.assertEqual(s.completed_keys(issues), {"a/1"})

    def test_ticks_sub_items_of_done_tasks_only(self):
        text = (
            "- [ ] 1. A\n  - Agent: `x`\n  - [ ] 1.1 first\n    - [ ] nested\n"
            "  - [ ]* 1.2 optional\n  - [ ] 1.3 skipped **Not done:** no test on main.\n"
            "- [ ] 2. B\n  - [ ] 2.1 open\n## Notes\n  - [ ] stray\n"
        )
        self.assertEqual(
            s.tick_text(text, {1}),
            "- [x] 1. A\n  - Agent: `x`\n  - [x] 1.1 first\n    - [x] nested\n"
            "  - [x]* 1.2 optional\n  - [ ] 1.3 skipped **Not done:** no test on main.\n"
            "- [ ] 2. B\n  - [ ] 2.1 open\n## Notes\n  - [ ] stray\n",
        )

    def test_ticked_parent_already_ticked_still_ticks_sub_items(self):
        text = "- [x] 3. C\n  - [ ] 3.1 a\n"
        self.assertEqual(s.tick_text(text, {3}), "- [x] 3. C\n  - [x] 3.1 a\n")
        self.assertEqual(s.tick_text(text, set()), text)

    def test_audited_specs_have_no_unmarked_open_sub_item_under_a_done_task(self):
        # After the spec 21 audit, every open sub-item under a ticked task in
        # specs 12 to 20 says why it is open, so a tick run changes nothing there.
        for path in sorted((ROOT / ".kiro/specs").glob("*/tasks.md")):
            text = path.read_text()
            done = {t.number for t in s.parse_tasks(path.parent.name, text)
                    if any(line.startswith(f"- [x] {t.number}.") for line in text.splitlines())}
            if path.parent.name >= "21":
                continue
            self.assertEqual(s.tick_text(text, done), text, path.parent.name)


if __name__ == "__main__":
    unittest.main()
