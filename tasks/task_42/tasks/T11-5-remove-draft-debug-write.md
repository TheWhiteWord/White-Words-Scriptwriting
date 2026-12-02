# T11.5 — Remove the draft debug write

Spec: `../spec-draft-versioning.md` §13, last paragraph; `../spec-agent-tools.md` §8.
Branch: `draft-versioning`.
Baseline: re-run before starting. This task changes no behaviour an agent can
call; the suite must come back identical.

## Objective

`app/mcp_server.py` writes `/tmp/draft_debug.txt` on every `draft` tool call:

```python
if name == "draft":
    import pathlib as _pl
    _pl.Path("/tmp/draft_debug.txt").write_text(repr(result)[:500])
```

A debug leftover in the request path: it writes outside the project, on every
call, and nothing reads it. Delete it, in its own commit, touching nothing else.

## Verified before starting

| Claim | Evidence |
|---|---|
| The write runs on every `draft` call, before the card detection | `app/mcp_server.py:108-111` |
| Nothing in the repo reads the file | grep over `src/`, `tests/`, `adapters/` — the only mention outside this task is the parent spec's §13 |
| The rest of that block is the card protocol and must stay | `app/mcp_server.py:112-141` — the `"draft_id" in obj` check, the dry-run gate, the `publish_bus` call |

## Tasks

- [ ] Delete the three lines and their `import pathlib as _pl`, leaving the card
      detection untouched.

## Tests

- The suite returns the same counts as the baseline, and no test referenced the
  file (verified by grep before the change).
- `story_draft action=stage` still publishes its `draft` bus event: the card path
  is the one thing in that block that matters, and it must be provably unchanged
  — the existing draft-card test is the proof.

## Notes

- This is the only commit in T11 that adds no test, because it removes no
  behaviour. If the implementer finds the debug write was load-bearing, that is a
  finding for `Notes.md`, not a reason to keep it.
