# T11.1 — `story_ref`, and reading any state

Spec: `../spec-agent-tools.md` §3–§5, §7.1 (D1, D2 settled).
Branch: `draft-versioning`.
Baseline: `2129 passed, 1 failed` (the known `test_no_hermes_imports`), re-run on
this branch before starting. T11 adds tests; it must not move that one.

## Objective

Let the agent name the *state* it means. Every read and write today goes to
`<project>/.story/story.db` — the open draft of the current branch — and nothing
in the tool layer can say otherwise, so "what does Draft 7 say about Mira" is
answered from the head and nothing reports the substitution.

This task adds one shared `ref` property, one resolver module, `ref` on the three
read tools, and the state that every read result now names. The write half of the
resolver, and the gate that uses it, are T11.3.

Out of scope: `story_history` (T11.2), the write gate on `story_draft` (T11.3),
the description audit (T11.4).

## Verified before starting

| Claim | Evidence |
|---|---|
| A tool receives only its own args and `root_path` | `app/mcp_server.py:78` — `handler(args, root_path=config.root)` is the entire call |
| No tool takes a database path; each derives `<project>/.story/story.db` itself | grep over `tools/`: `story_load.py:115`, `story_retrieve.py:318`, `story_search.py:61` |
| Each of the three has exactly one `get_db(project_path)` and one `exists()` check | `story_load.py:116,126` · `story_retrieve.py:318,336` · `story_search.py:62,65` |
| `ref_view` already yields a project path for any ref, and the current branch yields the project itself | `core/history/view.py:71` |
| Reading a draft is a copy, never an open | `core/history/view.py:30`; `FROZEN_MODE = 0o444` at `core/history/store.py:101`, applied at `:457` |
| A `ref` property with a full description is ~230 characters | measured; the whole registry is 21,695 (spec A2) |
| `diff._text` is the only composer that works from a state's materialised entities | `core/history/diff.py:208` |
| The demo has a manifest to test against | `data/demo/.story/history.db`, 4 branches, 10 drafts; `store.list_branches` 13 ms |

## Decisions taken

- **D1 settled: `ref` plus a refusal** (spec §4). This task takes the read half
  (`readable`); `writable` and its three refusal texts land in T11.3 so the gate
  and the tool that needs it arrive together.
- **D2 settled: `ref` on `load`, `retrieve`, `search`** (spec §5). Cross-state
  search cannot be rebuilt inside `story_history`; `story_history action=read`
  (T11.2) stays for the state the agent was handed.
- **Every read result names the state it read** — `"state": {"branch": …,
  "name": "main · open draft"}` or the draft's label. The read-side twin of
  `"on"` in T11.3, ~60 characters, and the thing that makes an omitted `ref`
  visible rather than silent.
- **`load` keeps its budget clause** (spec §5): an unscoped map is held to the
  response budget, a scoped `act=`/`sequence=` is not — so `ref` adds a copy and
  no size hazard, and the description says only that `diff` is the cheaper first
  question about another state.

## Tasks

- [ ] `tools/story_ref.py` (new): `REF_PROPERTY`; `ref_of(value)` accepting a
      dict, `snapshot:<id>`, `branch:<id>` or a bare id (bare = a saved draft, as
      in the HTTP routes); `readable(project_path, ref)` as a context manager
      over `view.ref_view`; `state_name(project_path, ref)` for the `state` key.
      An unknown id refuses with the ids that exist.
- [ ] `tools/story_load.py`, `story_retrieve.py`, `story_search.py`: merge
      `REF_PROPERTY` into `properties`, wrap the one `get_db` and the one
      `exists()` check in `readable(...)`, add `state` to the result. The
      `project` description says "(the story)"; the `ref` description says a
      saved draft or a branch's open draft, and that omitting it means the draft
      being worked on.
- [ ] `core/history/diff.py`: `_text` → `scene_text`, public, docstring says who
      calls it (a tool reading one scene from a state, T11.2).
- [ ] `tools/story_load.py`: one clause in the description — for another state,
      `diff` is the cheaper first question and a whole map is the largest answer
      this tool gives.

## Tests

- `readable` on a saved draft yields a project path whose entities match the
  draft; on the current branch it returns the project itself (same path, no
  copy); on a parked head, a copy, with the parked file's mtime unchanged.
- The three tools each return `state`, and each reads the ref's content rather
  than the head's — a fixture where the head and a draft differ in one field.
- An unknown ref refuses with the ids listed in the message.
- No `-wal`/`-shm` appears beside a snapshot after any of the three.
- `diff.scene_text` equals what the screenplay composer produces for the same
  scene, so the tool cannot drift from the assembly.

## Notes for the next tasks

- The registry size is reported in this task's final brief but **pinned by a test
  in T11.4**, once all five `story_history` actions exist; per-tool maxima, not
  one number, so a failure names the tool.
- A cache for `readable` is explicitly not built here (spec §4.3 of
  `spec-draft-versioning.md`): a copy is 7–14 ms, and a stale view is the one
  failure this feature cannot afford.
