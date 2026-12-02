# T11.3 — `story_history`: the write actions, and the write gate

Spec: `../spec-agent-tools.md` §4 (F-H3.1–4), §6.5, §6.6, §2.3, §2.4, §7.1.
Branch: `draft-versioning`.
Baseline: re-run before starting; T11 adds tests and must not move the one known
failure (`test_no_hermes_imports`).

## Objective

Two things that arrive together because each is the other's evidence:

1. **The agent can commit and branch.** `story_history action=commit` freezes the
   open draft as a saved draft; `action=branch` parks a draft as a new branch's
   head. Neither touches the story.
2. **A write aimed at a state that cannot be written is refused, and says what to
   do instead.** This is the task's real subject: with branches there are two
   states, and a write whose target is unnamed lands on the head and *succeeds* —
   the agent then tells the person it edited Draft 7.

`switch` and the deletes are **not** here: they replace the live database or
remove history, and both wait for T12's approval card (`Notes.md` T11).

## Verified before starting

| Claim | Evidence |
|---|---|
| `store.save_snapshot` refuses when the head equals its saved draft, with a sentence naming the draft | `core/history/store.py:649`, refusal at `:594` |
| A save leaves the head untouched — a draft is a copy of it | `store._save`, `core/history/store.py:571-648` |
| `store.branch_from` parks a copy and creates no live state | `core/history/store.py:725` |
| `store.switch` refuses while the head has open staged drafts | `core/history/store.py:744`; message names the draft ids |
| A staged draft lives in `story.db`'s `drafts` table and is *not* part of any saved draft | `spec-draft-versioning.md` §4.3; `core/drafts.py:227` |
| Backup names (`story_*.db` in `.story/backups`) and snapshot ids (`s-YYYYMMDD-HHMMSS-n`) are two namespaces | `core/backups.py:104-114`; `store._new_snapshot_id` at `:206` |
| A retried commit is harmless: the second is refused by the fingerprint guard | probe on the demo copy: `save_snapshot` twice → "Nothing has changed since …" |
| Write results are read by the card as `"draft_id" in obj` | `app/mcp_server.py:116` — do not rename an existing key |
| `story_draft`'s `stage` writes one row of the project's `drafts` table | `core/drafts.py:227-269` |

## Decisions taken

- **D1 settled: the refusal is the feature** (spec §4). `writable(project_path,
  ref)` answers with the project path, or refuses a saved draft, another branch's
  head, and an unknown ref. In T11 it has exactly two answers — there is one
  writable state — and that does not change after T12: writing into a branch you
  are not on would be a switch with no card and no safety backup.
- **The three refusal texts are the spec's**, verbatim in substance (§4.4): what
  the thing *is*, the numbered fix, the alternative. They live in
  `tools/story_ref.py`, one copy, because `story_draft` and `story_history` both
  raise them.
- **Every write result names the state it wrote** — `"on": {"branch": "main",
  "name": "main · open draft"}` — the write-side twin of T11.1's `state`. A
  successful write is then never ambiguous either.
- **`ref` goes on `stage` only.** `commit` and `discard` act on a `draft_id` that
  exists only on the head, so a `ref` there would be a second way to say the same
  thing (spec §8).
- **A commit says what it does not do.** Everything already approved is in the
  database; a commit freezes a copy. An agent that reads "commit" as "apply my
  edits now" will tell the person their work only just took effect — the confusion
  the UI's "Commit draft" label exists to avoid (spec A17, §6.5).

## Tasks

- [ ] `tools/story_ref.py`: `writable(project_path, ref)` and the three refusals;
      `state_on(project_path)` for the `"on"` key.
- [ ] `tools/story_history.py`: `action=commit` (`label`, `note`) over
      `store.save_snapshot`, returning the compacted `saved_draft` plus
      `previous` (the draft it now sits on); `action=branch` (`ref`, `name`) over
      `store.branch_from`, returning the branch, `head: "parked"`, and how to
      start writing there — switch in the app, or with approval once T12 exists.
- [ ] `tools/story_draft.py`: `ref` on `stage` through `writable(...)`; `"on"` in
      every write result (`stage`, `commit`, `discard`); one clause in the
      description naming a *staged* draft as a proposal held inside the open draft
      of the branch being worked on, not a saved draft (`story_history`), and that
      switching branch discards it.
- [ ] `tools/story_backup.py`: one clause — a restore replaces the open draft of
      the current branch; saved drafts and branches stay. (Verified: the copy goes
      into the live DB in place, so `.story/history/` is untouched.) Refuse an
      `s-…` id as a backup name, and a `story_*.db` name as a ref, each naming the
      other tool.

## Tests

- A commit on an unchanged head returns the core's own sentence and creates no
  file; a commit after a change writes one snapshot and leaves the live database's
  fingerprint identical.
- A branch parks a head, adds the manifest row, and leaves `story.db` unchanged
  (fingerprint before and after).
- **A write aimed at a saved draft writes nothing**: `story_draft action=stage`
  with `ref=snapshot:<id>` returns the refusal and the project's `drafts` table is
  byte-identical afterwards. Same for another branch's ref and for an unknown one.
- Every write result carries `on`, and the state it names is the one that changed.
- The refusal texts are pinned by their substantive sentences, not their
  whitespace — the ids in them vary by fixture.

## Notes for the next tasks

- `switch` and the deletes are T12's, behind the card. When they land, they reuse
  `writable`'s vocabulary and `state_name`, and they must surface `switch`'s
  refusal verbatim: the fix it names (commit or discard the open drafts) is
  something the agent cannot do for the person.
- Report this task's schema growth in the final brief; T11.4 pins the total.
