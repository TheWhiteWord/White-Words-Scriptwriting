# Fixes owed to task 42, from building the demo — for task 42

Companion to `tasks/task_43/findings-for-task-42.md`. That file records what the demo ran
into; this one lists only what has to CHANGE, after every finding was re-checked against HEAD
(branch `draft-versioning`) by running the real merge API, not by reading the summary. All
six are closed; each carries a short brief of what was done and what proves it. A6 was found
while rebuilding the demo for A5, which is why it is here and not in a finding.

Findings re-checked and CLOSED — no code change (kept here so nobody "fixes" them again):

- **F1's headline** ("`custom` silently applies `theirs`") was true when written and is fixed
  at HEAD: `ed909fc` gave a decision a `value` (API → row → `_conflict_value` → executor) and
  `c5fdb8d` posts it from the UI. Two residuals of it below (A1, A2).
- **F2** ("a branch with unsaved work contributes nothing") is false. `_source_view` reads
  `view.head_view`, and `switch` parks the outgoing head, so unsaved work does arrive — a
  merge of `field:character:kael:name` from an unsaved branch source applied and wrote the
  value. The true rule, worth knowing but not worth code: a branch source brings its parked
  head (unsaved included); the BASE comes from its last saved draft.
- **F3** (empty selection → `applied`, `applied: []`) is by design: `execute.apply` is
  specified and tested (`tests/test_history_execute.py:93`) to apply a no-op plan, and the
  workspace disables Preview/Apply at zero ticks (`merge.js:235-248`). The advice it carries —
  assert `applied` is non-empty when calling the API directly — stands.
- **F4** (different fields on each side is `take`/`keep`, not a conflict) is accurate and is
  fixture guidance, not a defect.

---

## A1 — a custom value is never checked against the field's type  — P1

**What.** `plan.py:992-995` (`_conflict_value`) rejects only `None`, and a non-string section.
Any other typed value is accepted, the decision reads answered, and the plan reports `ready`.

**Measured.** `custom` with `{"not": "a string"}` for `field:character:kael:name`:
`ready: True`, `decision.error: null`, the preview reports clean, then `apply` →
`status: "refused"`, `failures[0].error: "ProgrammingError: Error binding parameter 1: type
'dict' is not supported"`. The target is not damaged, but the plan promised a clean merge and
the failure arrives as an internal error at the last step, from the database rather than from
the decision.

**Fix.** Validate the typed value against the field's type in `_conflict_value`, and
`ctx.reject(...)` with a message a person can act on, so the decision stays open.

**Done.** `plan.py` checks the answer against `ENTITY_SCHEMAS[type][name]["type"]` before it
becomes an op (`SHAPE_TYPE` / `SHAPE_WORD` / `_cannot_use`); a section still has to be text,
and a missing value keeps its old wording. Same scenario now ends at `ready: False` with
`“name” on a character takes text, not dict.`, the preview reports `blocked`, and the target
is untouched — the `ProgrammingError` is unreachable from here. Tests: a wrong shape for a
list field is refused with the sentence a person reads, a list value is taken, and the
existing D2 custom / section cases still pass (`tests/test_history_plan.py`, 90 green).

---

## A2 — the op summary says "use your own" for every custom answer  — P2

**What.** `plan.py:967-972` writes `use your own <field>` whenever the answer is `custom`,
whoever wrote the value. That summary is the text the Preview and the Apply confirmation list
(`merge.js:256`).

**Measured.** Custom value `"Kael Merged By Hand"` on `field:character:kael:name` lists as
`Character "Kael Ours": use your own name` — the value written is neither side's.

**Fix.** Say what a custom answer actually does ("keep your own wording, edited", or name the
value's origin), and leave `take theirs` for `theirs`.

**Done.** The summary now reads `use what you typed for name` for a custom answer, whoever
wrote the value, and `take theirs for name` stays for `theirs` and for a `take`. Reads the
same for a field and a section, which is why it is not "use your own". Test pins the sentence
(`test_a_custom_answer_is_summarised_as_the_value_you_typed`); the two existing tests that
pin `take theirs` are unchanged.

---

## A3 — clicking "custom" still writes theirs  — P2

**What.** `merge.js:338` seeds a D2 custom answer with `d.theirs`, and `merge.js:377` posts
that seed at once. Clicking "custom" and then Apply writes theirs — the shape F1 reported,
one click away, now visible in the textarea.

**Fix.** Open the box empty for D2 (`starter()` returns `undefined`); the backend already
answers `Write the value you want to keep.` and keeps the decision open. The other starters
(D1 id/name, D3 place, D4 role, D7 list) are valid defaults and stay.

**Done.** `starter()` moved out of `show()` to module scope (pure, and now exported as
`D.merge.starter` so the harness can exercise it — the render functions were the only
testable surface before, and this decision was invisible to them). D2 returns `undefined`,
so clicking "custom" posts `{choice, set_by}` with no value, the card shows the server's
`Write the value you want to keep.`, and Apply stays disabled. Re-clicking "custom" keeps
what was already typed instead of clobbering it. Harness: three checks — D2 starts empty with
an empty textarea, a re-click keeps the typed value, and D4 `custom` / D1 `keep-both` still
start from a usable value (`tests/projects_harness.js`, 184 checks green).

---

## A4 — the refusal for a source that is the current branch names the wrong thing  — P3

**What.** Merging the branch you are on into another branch raises
`ValueError: 'main' is the branch you are working on; read the project itself.` (`view.head_view`
speaks for a compare/read caller; the merge asked the opposite question).

**Measured.** `session.start(target="other", source={"kind":"branch","id":"main"})` with `main`
current → that ValueError.

**Fix.** Catch it in `_source_of`/`session.start` and refuse with the merge's own sentence:
save the branch, or merge its draft, before bringing it into another branch.

**Done.** `session._source_checked` now holds both refusals — self-merge (unchanged wording)
and "this is the branch you are working on", which explains that it has no parked copy and
says what to do instead: save a draft there and merge that, or switch to the target branch
first. `start` and `candidates` both call it, so the compare page and the merge agree, and
the copy of the self-merge check that both had is now written once. Test:
`test_a_source_that_is_the_branch_you_are_on_is_refused_in_the_merges_own_words`, on both
entry points (`tests/test_history_session.py`).

---

## A5 — `build_demo.py` calls `apply(..., complete=True)`, which no longer exists  — P1 (task 43)

**What.** `tasks/task_43/build_demo.py:371` and `:487` pass `complete=True`. `session.apply`
takes `(project_path, session_id)` only; parentage is derived from the selection since
`03b2860`. The generator raises `TypeError` on HEAD, so the demo cannot be rebuilt.

**Fix.** Drop the kwarg; `_merge_complete` already asserts a two-parent draft, which is the
claim it was standing in for.

**Done.** Both call sites (`build_demo.py:371`, `:487`) call `session.apply(project, sess["id"])`.
The parent is derived: `_parent_source` records the source when the selection covers every
tickable item and the source is a saved draft, and both sites select a superset of the
tickable items — so the claim the kwarg was standing in for still holds. Checked on a
throwaway project rather than your demo root (the build refuses an existing target, and
`--force` would replace it): merge a saved draft with everything ticked, apply, save →
`saved draft parents` came back with two ids, `two-parent draft: True`. The comments that
named "complete" as a flag now name the rule (all ticked + saved draft); the docstring of
`_merge_complete` says so too.

---

## A6 — the demo's open merge asserted a decision it no longer raises  — P2 (task 43)

**What.** `build_demo.py:467` starts the last session and asserts `not plan["ready"]` while
leaving the selection empty. Since `deab0c1` ("ask nothing about a conflict nobody selected")
an unselected conflict raises no decision, so the plan is ready and the build stops:
`ASSERT FAILED: the open merge should still be waiting on a decision`. Found by rebuilding the
demo for A5; the repo's demo could not be regenerated.

**Fix.** Select the conflict before asserting, and pin the decision it raises, so the session
the reader opens is the one the checklist in `verify.md` describes.

**Done.** The generator selects `field:scene:glinda-and-home:one_sentence`, then asserts the
plan asks exactly one `D2` and is not ready. Build now runs to the end:
`open merge: 1 conflict left for the reader (field:scene:glinda-and-home:one_sentence), branch
the-ending`, and its own `verify()` reports `10 drafts | 2 merge edges | sessions {'applied':
2, 'open': 1}`.

The demo was rebuilt (`--force`, writes only `~/white-words-studio/projects/demo`). The
rebuild is **content-identical** to what shipped — same story hash over every entity and
section (84 entities, 499 sections), same ten drafts, same four branches — and differs in one
respect: the open session now carries that selection. So the shipped bundle was not rebuilt
file by file (fresh snapshot ids would churn twenty binary files for no content); the one
row was updated in place instead, and `seed-demo` now opens the merge on its decision:
`decisions: [('field:scene:glinda-and-home:one_sentence#D2', 'D2', 'mine')]`, `ready: False`.
