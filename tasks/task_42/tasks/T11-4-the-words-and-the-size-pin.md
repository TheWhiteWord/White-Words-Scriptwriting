# T11.4 — The words, and the size pin

Spec: `../spec-agent-tools.md` §2.2, §2.3, §2.4, §6.8, §9, §12.
Branch: `draft-versioning`.
Baseline: re-run before starting; the last T11 task to touch the suite.

## Objective

No new behaviour. Make the boundary tell the truth in three ways:

1. **The qualifier rule holds everywhere** (spec §2.2): no tool text says "draft"
   without saying *staged* or *saved*. `story_draft`'s and `story_history`'s
   descriptions are the pair an agent has to keep apart, and `story_backup`'s is
   the third that touches the same ground.
2. **The skill's tool list is complete.** `SKILL.md:14` names all eleven tools;
   with two more it is wrong for the whole session.
3. **The schema size stops being an accident.** A test pins each tool's size as a
   ceiling, so growth is a deliberate commit and the owner's later hygiene pass
   lowers the ceilings on purpose rather than discovering them.

The cleanup of the existing prose — notably `admin`'s ten-action list written
twice, 979 + 1,113 characters of its 4,988 — is **not** in this task. The owner
owns that as a separate pass (spec §12); this task only freezes the numbers it
starts from.

## Verified before starting

| Claim | Evidence |
|---|---|
| `draft` says "propose" but never "staged" | `tools/story_draft.py:152-161` |
| `backup` describes a project-wide replace without saying what survives it | `tools/story_backup.py:6-20` |
| `admin`'s action list is written twice | measured: 979 chars top-level + 1,113 in the `action` property, of 4,988 |
| The registry is 21,695 characters across 11 tools | measured; the split is admin 4,988 · draft 5,306 · load 3,712 · retrieve 1,454 · backup 1,406 · memory 1,279 · describe 1,301 · import 826 · search 657 · dashboard_link 392 · export 374 |
| The skill names every tool | `adapters/hermes/assets/skills/ww-scriptwriter/SKILL.md:14` |
| The chat's retry guard keys off tool names | `web/js/chat-app.js:8` `WRITE_TOOLS`; used at `:252` |
| `build_registry()` is what the verify step compares against the live endpoint | `app/mcp_server.py:47`; `adapters/hermes/setup.py:320-326` |

## Decisions taken

- **The pin is per tool, as ceilings.** One total would fail without saying which
  tool grew. Each entry is today's size (after T11.1–T11.3), rounded up, with a
  comment naming the spec section that justified the ones this feature added.
- **The vocabulary test is a table of required phrases, not a regex sweep.** A
  clever pattern over prose fails on the next honest sentence; a table of five
  assertions says which tool lost its clause.
- **No renames**, of tools, arguments or wire keys (spec §2.2): `draft_id`,
  `draft`, `backup` and `commit` all stay.
- **`WRITE_TOOLS` gains `history`.** A commit and a branch are writes; a retried
  commit is refused by the fingerprint guard, so the retry prompt stays honest
  without new wording.

## Tasks

- [ ] Audit the clauses T11.3 added: `draft`'s staged-vs-saved sentence, `backup`'s
      "a restore replaces the open draft of the branch you are working on; saved
      drafts and branches stay", and the two namespace refusals. This task owns
      their *pinning*, not their wording — if one is missing, add it here and say
      so in the brief.
- [ ] `adapters/hermes/assets/skills/ww-scriptwriter/SKILL.md`: the tool-name list
      gains `history` (and `decision`/`merge` are added when their tasks land);
      nothing else changes — no drafts rule, no merge rule (spec F-H1.4).
- [ ] `web/js/chat-app.js`: `WRITE_TOOLS` gains `history`.
- [ ] `tests/test_tool_schemas.py` (new): the per-tool size ceilings, and the
      vocabulary table — for each of `draft`, `history`, `backup`, the phrase its
      description must contain, so a rewrite cannot silently drop the
      distinction.
- [ ] Report in the final brief: the registry total before and after T11, and the
      per-tool deltas this feature caused.

## Tests

- The size pin passes with the ceilings and fails when a description grows past
  one, naming the tool and the tool's section of the spec.
- The vocabulary table passes for the three tools that talk about drafts.
- `build_registry()` still returns every name the verify step expects —
  `white-words hermes verify`'s comparison is the integration proof, and it reads
  the same function.

## Notes for the next tasks

- T14–T16 add `story_decision` and `story_merge`; each raises its ceiling in its
  own commit, with the spec's estimate (700 and 2,000 characters) as the target.
- **Do not write the pin as "the registry shrinks in manual mode".** The mode is
  per project and cannot filter the registry — it is built once per app, before
  any project is open (spec §7.3). `story_merge` is registered for every profile
  that allows merges and refuses per project; only the Hermes profile config can
  remove it.
- The owner's hygiene pass has two standing items: `admin`'s duplicated action
  list (~1,000 chars) and the historical sentences in `_delete_project`'s
  docstring ("used to keep only a copy", "used to demand a typed DELETE") — both
  are git log, not comments, under the appendix's rule.
