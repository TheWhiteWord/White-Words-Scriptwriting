# T11.2 — `story_history`: the read actions

Spec: `../spec-agent-tools.md` §6, §6.2, §6.3, §6.4, §9.
Branch: `draft-versioning`.
Baseline: `2129 passed, 1 failed` plus whatever T11.1 added; re-run before starting.

## Objective

Give the agent the branch graph and the difference between any two states, at a
size the host will not spill. Three actions — `list`, `diff`, `read` — over the
functions `core.history` already provides, and the compaction that makes them fit
under the response budget.

The measurement that shapes this task: **`diff.compare` returns 116,260
characters** between two saved drafts of the demo, against a 35,000-character
budget, because the script block carries both sides' full composed text for every
scene (80,263 of the 116k). Returning it whole would spill on every call and hand
the agent a preview of the thing it asked for.

Out of scope: `commit` and `branch` (T11.3), `switch`/deletes (T12), the
description audit (T11.4).

## Verified before starting

| Claim | Evidence |
|---|---|
| `store.list_branches` returns branches, drafts and parents, 5,653 chars in 13 ms on the demo | measured; `core/history/store.py:289` |
| `graph.summary` costs 7,822 chars and 69 ms (it copies every parked head) | measured; `core/history/graph.py:31` |
| `diff.compare` is 116,260 chars: 24 items = 2,927 · 13 changed entities = 24,203 · script block = 80,263 | measured on the demo, `s-20261126-202650` → `s-20261126-202651-8` |
| A stored draft row costs 491 chars because of `note`, `fingerprint`, `counts`, `schema_version` | measured; `_snapshot_row` at `core/history/store.py:234` |
| `diff.load` + `logical.materialize` give a state's entities without opening the state | `core/history/diff.py:42` |
| `diff` items carry `key`, `kind`, `type`, `id`, `name`; entity status is on the entity row, not the item | `core/history/diff.py:294-336` |
| `store.head_state` costs one fingerprint for the current branch | `core/history/store.py:312` |
| `core.budget.max_response_chars()` defaults to 35,000 and `json_size` exists | `core/budget.py:41`; used by `story_describe.py:220` |

## Decisions taken

- **The item list is the answer; text is on request** (spec D6, settled).
  `detail=<item key>` expands one item's two values, and for a section or a
  scene's text a `difflib` line diff rather than both sides. `detail` takes the
  same keys `story_merge` will select with — one vocabulary, two tools.
- **`list` compacts, and other branches' change counts are opt-in** (spec D5,
  settled): per draft `ref`, `label`, `seq`, `created_at`, `parents`; per branch
  `id`, `name`, `is_current`, `saved_draft`, and `head` only when
  `branches: true` paid for the copies. Newest 12 drafts per branch with
  `earlier: n` and the call that expands it.
- **`read` is one entity, or one scene's script — never the whole script**
  (spec §6.4): 15 scenes compose to 80k characters, and an agent asking "how does
  Draft 7 read" is better served by `diff`.
- **No `conflict` in a diff**: it is a three-way word. Counts are `added`,
  `removed`, `changed`, `unchanged`.
- **The module is registered in `TOOL_MODULES` here**, not in T11.4: the tool
  exists from this task, and `white-words hermes verify` compares the live list
  against `build_registry()` (`adapters/hermes/setup.py:320-326`).

## Tasks

- [ ] `tools/story_history.py` (new): `SCHEMA` with `action: list | diff | read`,
      and `handler(args, **kwargs)` resolving the project with `resolve_project`
      and returning `json.dumps`.
- [ ] `list`: current branch and its saved draft from `store.head_state`; every
      branch and draft from `store.list_branches`, compacted; `branches: true`
      adds `graph.summary`'s per-head change counts. Returns `drafts` newest
      first, `earlier`, and the exact `limit` that expands.
- [ ] `diff`: `a` and `b` as refs (reuse `story_ref.ref_of`), `view: entity |
      script`, `detail`. Builds through `view.ref_view` for each side and
      `diff.compare`, then projects to items + counts; `detail` looks the item up
      and returns its values (or the line diff for a section / scene text).
- [ ] `read`: `ref`, `entity_type`, `id` — one entity's fields and sections
      through `readable` (the same shape `story_retrieve` returns), or a scene's
      composed text through `diff.scene_text` (T11.1).
- [ ] `app/mcp_server.py`: `story_history` in `TOOL_MODULES`.
- [ ] Every response carries `state` for the ref it read (T11.1's key), and `list`
      carries `current` naming the branch and its open draft.

## Tests

- The demo's diff answers in **under 4,000 characters** with 24 items and the
  four counts; `detail` on one section returns one `difflib` block, not two texts;
  `view=script` returns scene items only.
- `list` on a fixture with 30 drafts returns 12 per branch, `earlier: 18`, and
  `limit: 30` returns all of them; `branches: true` adds `head.changed` and costs
  a copy per parked head (assert the file's mtime is unchanged, not the time).
- `read` on a draft returns the draft's text, not the head's, and the result says
  which state it read.
- Every path refuses an unknown ref with the ids listed.
- A project with no manifest is refused or reports no history — never adopted by
  a read (`store.list_branches` opens the manifest, `graph.summary` guards it).

## Notes for the next tasks

- Report the module's schema size in the final brief; T11.4 pins it.
- **The project's mode is not in this task's response, and that is deliberate**
  (spec D8: the mode is per project, stored in the project's manifest, defaulting
  to `manual`). Nothing in T11 reads it — `commit` and `branch` are allowed in
  every mode, and no execution action exists until T16. T14 adds `"mode": …` to
  `list`, when the first thing exists that has to check it; adding a key to a
  result is not a schema change, so nothing is saved by doing it now.
- `graph.summary` copies every parked head — if a project with many branches ever
  makes `branches: true` too slow, the fix is a cheaper tip (fingerprint of the
  parked file) rather than a cache.
