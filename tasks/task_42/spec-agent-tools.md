# Spec — the agent's tools for drafts and branches (T11)

Status: **draft for review** · Branch `draft-versioning` · Companion to `spec-draft-versioning.md` §11.
Read this together with that spec: it decides *what the history feature is*; this one decides *what the
agent gets to do with it, and in what words*.

Scope, deliberately uneven:

- **§2–§5 answer the three HUMAN DEVELOPER NOTES** in `spec-draft-versioning.md` §11. The first is
  vocabulary, the second is path resolution, the third is the read-only state. Each ends in a numbered
  finding the first task can act on.
- **§6 is the whole `story_history` surface**, sized against the tool budget measured in §1.
- **§7 is `story_merge` and the decision-support pattern** — the three modes, the two modules the modes
  split it into, and the context contract it shares with manual entity forms.
- **§12 is the tool layer's token cost** — what it is, what it is not, and the levers. Added later, out
  of order, while discussing D1 and D2.

Every claim marked *Verified* was read in the code at commit `b69b979` or measured by running it.
Line numbers are at that commit.

### Where this stands

| | |
|---|---|
| **Settled** | D8 the mode is per project, stored in the project's manifest · D9 decision context is pushed, so the chat docks on the projects page · D1 the write gate is option A, and every result names the state it touched · D2 option (a), `ref` on all three read tools, with the `state` key · D3 "staged draft" / "saved draft" everywhere, no renames · D4 `commit` in both tools, one verb two objects · D5 `list` compacts · D6 `diff` returns no text by default · D7 the merge is for the person · §7.1 authorship is always allowed, execution is gated · §7.2 three modes, one setting, AUTO covers everything including the project lifecycle · §7.3 two modules split by audience (`story_decision`, `story_merge`) · §7.7 keep `delete_project`, card it, resolve it exactly |
| **Open, blocks T11** | nothing — the five tasks are written in `tasks/` (T11-1 … T11-5) |
| **Open, blocks T14–T16** | T12's card design · D10's four recommendations, awaiting a yes (§7.6) · the UI task that mounts the chat on the projects page (D9) |
| **To verify** | nothing that blocks a build. The tool-list-at-session-start question now only matters if a *profile* leaves `story_merge` out; a per-project mode cannot filter the registry at all (§7.3) |

One item in the parent spec's *To verify* list is closed by §7.7: what `delete_project` does with files under
`.story/` — it moves the folder whole, so `history.db` and every saved draft survive.

---

## 1. Facts read in the code

| # | Fact | Where |
|---|---|---|
| A1 | The agent reaches the app through one MCP server whose tools are a flat list. Each module is one SCHEMA dict plus `handler(args, **kwargs)`. The server calls `handler(args, root_path=config.root)` — **that call is the only context a tool ever receives**: its own arguments and the projects root. No conversation id, no token, no "what the user is looking at". | `app/mcp_server.py:22,78` |
| A2 | Every tool schema is sent to the model on every turn. Today: **21,695 characters ≈ 5,400 tokens** for 11 tools (`admin` 4,988 · `draft` 5,306 · `load` 3,712 · `retrieve` 1,454 · `backup` 1,406 · `memory` 1,279 · `describe` 1,301 · `import` 826 · `search` 657 · `dashboard_link` 392 · `export` 374), measured by dumping `build_registry()`. | measured |
| A3 | **No tool takes a database path.** A tool takes `project` — a slug or a directory — and derives `<project>/.story/story.db` itself. Verified by grep over `tools/`: every mention of `story.db` is that derivation or an existence check. | `tools/*.py` |
| A4 | `resolve_project` resolves, in order: an existing directory (used as-is), an exact slug under `<root>/projects`, then a fuzzy match at 75/100 on slug and on the project row's name. So the "manual path" option the human note asks about already exists, and it is **per project, never per database**. | `tools/story_resolve.py:22` |
| A5 | The history files are not projects. `history.db`, `history/snapshots/<id>.db` and `history/heads/<branch>.db` all live inside `<project>/.story/`. Nothing outside `core/history` ever names them; a state is addressed as a **ref** — `snapshot:<id>` or `branch:<id>`, a bare id meaning a saved draft — and reading one has no path in its signature. | `core/history/store.py:119-136`, `app/routes/history.py:32`, `core/history/view.py:71` |
| A6 | `view.ref_view(project_path, ref)` yields a project path for any ref: the project itself for the current branch, a private copy for a saved draft or another branch's head. Reads and writes both take that project path; there is no other entry point. | `core/history/view.py:30,48,71` |
| A7 | A saved draft is **never opened read-write** — it is copied with SQLite's backup API into a temp project directory, and the snapshot file stays `chmod 0444`. | `core/history/view.py:1-22` |
| A8 | The chat panel mounts **only inside a project page**: `mount()` returns unless the hash matches `#/p/<slug>`. The reader (`#/drafts/<slug>/read/<ref>`), compare and merge pages have no chat today; they are served by `projects.js:167-171`. | `web/js/chat-app.js:388`, `web/js/projects.js:167` |
| A9 | Chat context reaches the agent as **text in its system prompt**: `build_bootstrap(slug, name, attachments)` writes `kind:id (label)` per attachment, and the attachments are collected from the DOM (active view, open entity panel, stats tab). There is no ref among them. | `chat/context.py:6`, `web/js/chat-app.js:272` (`collectContext`) |
| A10 | An approval card is executed **by the app, not by the agent**: Approve → `POST /api/projects/{slug}/drafts/{id}/approve` → `core.drafts.commit`. The agent is told afterwards. So "the agent proposes, the person executes" is already the shape of the one card that exists. | `web/js/chat-app.js:173`, `app/routes/drafts.py:10` |
| A11 | `core.history` already offers everything a tool needs as plain functions taking a project path and raising `ValueError`: `store.{list_branches,head_state,save_snapshot,branch_from,switch,delete_branch,delete_snapshot,rename_branch}`, `session.{start,show,set_selection,set_decision,preview,apply,discard,candidates}`, `diff.compare`, `graph.summary`, `listing.{summary,status}`. T10 kept the routes thin so a tool repeats none of it. | `core/history/*.py`, `Notes.md` T10 |
| A12 | The response budget: `core.budget.max_response_chars()` defaults to **35,000 characters**, overridable by env, then config. A host that spills a longer result leaves the agent a ~1.5k preview it cannot read past. | `core/budget.py:24,41` |
| A13 | `diff.compare` returns **116,260 characters** between two saved drafts of the demo project. Its parts: 24 items = 2,927; 13 changed entities with their values = 24,203; the script block = 80,263, because it carries **both sides' full composed text for every scene**, changed or not. | measured, demo fixture |
| A14 | The rest of the demo's payloads, at 4 branches / 10 drafts / 15 scenes: `store.list_branches` 5,653 chars in 13 ms · `graph.summary` 7,822 chars in 69 ms (it copies every parked head) · `listing.status` in 22 ms · `session.show` 9,234 chars in 45 ms with 16 items and no selection · `session.start` 12 ms. | measured, demo fixture |
| A15 | A stored draft row costs **491 chars** as it sits in `list_branches` (label, note, `fingerprint`, `counts`, `schema_version`); a branch row 165. A hundred drafts would be ~49k chars of listing — the whole budget, before anything else. | measured |
| A16 | The word "draft" already means five things in this codebase (parent spec §1); three of them are visible to the agent: `story_draft`'s staged proposal (`draft_id`), a saved draft (a snapshot), and the title-page `draft` field, which `story_describe` reports. | `core/constants.py:488`, `core/drafts.py:227` |
| A17 | The UI's word for freezing the open draft is **"Commit draft"**, not "Save draft", and deliberately: an approved change is already in the database, so "save" would suggest unsaved work that committing would rescue. The button commits a draft that exists, freezing it. | `web/js/draft-chip.js:21`, `web/js/projects.js:113`, `web/js/history-dialogs.js:26` |

---

## 2. Human note 1 — the two kinds of draft

> *"The user may refer to 'drafts' both to indicate an entity draft and a script/project draft… we must
> verify that the tool descriptions clearly indicate the type of draft they operate on."*

### 2.1 The two senses that matter to the agent

| | **staged draft** (proposal) | **saved draft** (snapshot) |
|---|---|---|
| What it is | an op list awaiting approval, stored in a row of `drafts` inside `story.db` | an immutable copy of the whole project database |
| Created by | `story_draft action=stage` | `story_history action=commit` |
| Committed by | `story_draft action=commit` — the changes reach the story | `story_history action=commit` — the state is frozen as a copy |
| Changed by | re-staging the same id replaces it | nothing; ever |
| Destroyed by | `discard`, commit, or **switching branch** (deliberately not part of any saved draft) | deleting the draft, or deleting a branch that is its only keeper |
| Reaches the story | only on `commit` (or the card's Approve) | never — it is a copy *of* the story |
| Addressed by | `draft_id` | a ref: `snapshot:<id>` |
| What losing it costs | the proposal, re-stageable in one call | a point in time, unrecoverable |

The remaining senses are none of the agent's business: `chat.db.messages.drafts` (the chat's record of
cards), the title-page `draft` field (a string the writer types, reported by `story_describe`), and the
`drafts` *table*, which is internal.

### 2.2 Wording rule (a rule for us, not for the agent)

**Never the bare word "draft" in tool text.** Always *staged draft* or *saved draft*. Reasons it is
worth the extra word every time:

- It is a **noun-level** distinction, not a behavioural instruction. The agent is not told what to do
  when it sees "draft"; it is told what each thing *is*. That is exactly the "make the distinction
  clear, don't micromanage" the note asks for.
- Behavioural rules in a description have to be *right*; a qualifier only has to be *true*. They age
  better and they cannot be misapplied.
- It costs ~4 characters in a description and 0 in the schema, so the budget in A2 does not notice.
- **It lets the verbs be shared.** `commit` is the action in both tools and reads correctly in both once
  the object is named: one commits a *staged draft* into the story, the other commits the *open draft* as
  a copy of it (§6.5). A shared verb with a named object is not a collision; a shared verb with a bare
  "draft" would have been.

Two places the rule does not reach, decided once so nobody reopens them:

- **Arguments keep their names.** `draft_id` stays `draft_id` (renaming it breaks the card protocol in
  `mcp_server.py:116`, the approve route, and the UI); `story_draft` stays `story_draft` (it is in
  `WRITE_TOOLS` in `web/js/chat-app.js:8`). The description says once what a `draft_id` names.
- **Tool results keep their keys.** The card is detected by `"draft_id" in obj`, so a staged result may
  not be given a differently named envelope. See §2.4.

### 2.3 Audit of the eleven descriptions

| Tool | Line that already says it | Change in T11 |
|---|---|---|
| `draft` | "Propose a batch of entity changes; writes nothing until the user confirms… Call action=list for open drafts." | Says "propose" but never "staged". **One clause**: a staged draft is a proposal held inside the open draft of the branch you are working on; it is not a saved draft (`story_history`), and switching branch discards it. The last part is the fact an agent cannot get from anywhere else and the one that bites. |
| `history` | — | New. Every action says *saved draft* or *branch*. §6. |
| `backup` | "Backups of the project database… action=restore replaces the WHOLE project with an earlier backup" | **One clause**: a restore replaces the open draft of the branch you are working on; saved drafts and branches stay as they are. Verified true: `restore_backup` copies into the live DB in place, so `.story/history/` survives untouched. |
| `admin` | "Entity content itself is NOT here — create and edit through story_draft." | **One clause** on `restore`: same role-collision guard as before, unchanged; no draft language needed. Nothing else: it never touches history except through `delete_project`, which takes the folder and with it the saved drafts. Worth saying in the `delete_project` line? No — too rare to spend the characters. |
| `load`, `retrieve`, `search` | "Project slug or name" | Gain `ref` (§4); the `project` line becomes "(the story)", and a ref is "a saved draft or a branch's open draft". |
| `describe` | — | Unchanged, and it has no `project` argument to give a ref to: it describes entity types, not a project. |
| `memory`, `import`, `export`, `dashboard_link` | — | Unchanged. `memory` writes a fact, `import` builds a project, `export` writes Markdown from the head. None is asked about a draft. |

`story_merge` is out of scope here (§7) but inherits the rule: its actions name *the target branch's
open draft* and *the source saved draft or branch*, never "draft" alone.

### 2.4 Where the agent actually learns the distinction

From **results**, not descriptions. A model reads its own tool output far more carefully than the
schema prose, and it re-reads it for every call:

- `story_draft action=stage` keeps its shape but every write result gains **`"on"`**, the state that
  was written: `"on": {"branch": "main", "name": "main · open draft"}`. One key, ~60 characters, and it
  answers "where did that go?" without a second call.
- `story_history action=commit` returns `{"saved_draft": {…}, "previous": …}` — the envelope word is free
  here because the tool is new. `branch` returns `{"branch": {…}, "head": "parked", "to_write_here": …}`.

Findings:

- **F-H1.1** The qualifier pair is *staged draft* / *saved draft*, applied to tool text only. No
  argument, tool or wire key is renamed. (§2.2)
- **F-H1.2** Two existing descriptions need one clause each (`draft`, `backup`); three need `ref`; the
  rest need nothing. That is the whole cost of the distinction. (§2.3)
- **F-H1.3** The distinction is carried by results as well: every write names the state it wrote to.
  (§2.4)
- **F-H1.4** `SOUL.md` and `SKILL.md` gain *no* rule about drafts. Their one change is the tool-name
  list (`SKILL.md:14`), which names all eleven tools and would otherwise be missing two.

---

## 3. Human note 2 — paths to the new databases

> *"We must verify that… the agent has access to the new paths to the dbs… if it is automatically
> resolved, we must verify that the logic of the path resolution is aware of the new dbs."*

### 3.1 Answer: the question dissolves, and that is the finding

Path resolution is automatic (A3, A4) and **a state is not a path**. The unit of addressing is the
project; a saved draft, another branch's head and the live database are three *states of one project*,
named by a ref and materialised by `ref_view` into a throwaway project directory when a reader needs a
project path (A5, A6). So:

- there is no new path for the agent to learn, and **no helper to write**: a helper that handed out
  `history/snapshots/<id>.db` would hand out exactly the file A7 says nothing may open;
- the resolution logic is not "unaware of the new dbs" — it must stay unaware, because a tool that
  resolved one of those files into a project path would be a hole in the design, not a feature;
- what is missing is not a path but a **`ref` argument**, which is §4.

### 3.2 What the agent keeps

The escape hatches it already has, unchanged:

- `project` accepts a directory (A4), so a question about *another project* works, and a path the user
  pastes from their file manager works.
- `story_backup` addresses backups by *name* inside `.story/backups/` (`story_*.db`), which is its own
  namespace, unrelated to history. A snapshot id looks like `s-20261126-202651-3`, a backup name like
  `story-20261126-after-the-table-read.db`; close enough to be confused. Both refusals name the other
  tool (`story_backup` on an `s-…` id: "that is a saved draft, not a backup — story_history lists
  those"; `story_history` on a `story-*.db` name: "that is a backup — `story_backup action=restore`").

### 3.3 One residual asymmetry, recorded and accepted

`resolve_project`'s fuzzy step reads the project's display name **from the live `story.db`** — that is,
from the current branch's head (A4). A project whose name was changed on another branch is matched by
the name on the head, not the name in the draft under discussion. Accepted: folder slugs do not move,
a project name is one field of one entity, and closing this would mean opening a parked head on every
fuzzy miss.

Findings:

- **F-H2.1** No path helper, no new path, no change to `resolve_project`. The agent addresses a project
  by slug and a state by ref. (§3.1)
- **F-H2.2** Tools gain one shared `ref` property and one shared resolver; §4 defines both.
- **F-H2.3** `ref` and `backup=` are two namespaces, and each refusal names the other tool. (§3.2)

---

## 4. Human note 3 — writing to a state that cannot be written

> *"I wonder if there is a way to make it so any write attempt on a read-only draft by the agent is
> blocked, and gives back a message… and propose the user if he wants to open an existing open draft or
> a new branch from the draft instead."*

### 4.1 The hazard is not where the note puts it

Reading is impossible to write to: a saved draft is copied, its file is `0444`, and no tool can reach
its path at all (A5–A7). Nothing needs blocking, because nothing can happen.

The hazard is the opposite, and it is worse, because it **succeeds silently**:

| # | What the user says | What happens today | Why it is bad |
|---|---|---|---|
| H1 | "Move that scene into Act II" while reading Draft 7 | the write lands on the current branch's open draft, which may be ten saves ahead | the change is real, somewhere else, and nobody is told |
| H2 | "Add a note to Draft 7" | same, and the agent then reports "I added it to Draft 7" | a false statement about the user's own project |
| H3 | "Change the line in `lion-arc`" (another branch) | same — that branch's head is a parked file, unreachable from a tool | the user's other branch silently diverges from what they asked for |

All three are the same defect: **the write's target is unnamed**. A single-state tool layer had nothing
to name; with branches there are two, and the agent is the only caller that can get it wrong.

### 4.2 Options

| | Mechanism | Cost | Verdict |
|---|---|---|---|
| **A** | `ref` on every write tool, resolved by one shared helper: the current head, or a refusal that names both ways forward | ~20 lines in one module, one property per write tool, one key in results | **recommended** |
| B | The app stores "what the user has open" in `state.json`; write tools read it and refuse | a second source of truth, a stale value after a closed tab, and a refusal that depends on which browser window is focused — untestable without a browser | rejected |
| C | Nothing; one sentence in the bootstrap, plus the UI naming the state | zero code, and every failure in §4.1 survives when the model forgets | rejected as the only mechanism, kept as a complement |
| D | No chat on the pages that read a state (which is already true, A8) | removes the situation for now, but the merge workspace is specified to dock the chat (§12), so it comes back | not a guard |

Option B deserves one more sentence, because it is the intuitive one. Multi-window aside, it makes a
tool's answer depend on state the tool cannot see and the caller cannot set: a scripted run, a test, or
a second browser tab would get different answers for the same call. Every other rule in this codebase
is a function of the arguments. Keep it that way.

### 4.3 The mechanism, precisely

One new module, `tools/story_ref.py`, holding the only copy of three things:

```
REF_PROPERTY   the schema dict, merged into every tool's properties
readable(project_path, ref)   -> context manager yielding a project path (view.ref_view)
writable(project_path, ref)   -> project path, or raises RefusedWrite with the message in §4.4
```

`writable` has exactly two answers in T11, and this is the point worth stating plainly:

- **the project itself**, for no ref or for `branch:<current>` — the only writable state there is;
- **a refusal**, for a saved draft, for another branch's head, and for an unknown ref.

`switch` arrives in T12 behind the approval card (`Notes.md` T11), so "write to another branch" cannot
become legal in T11 by adding an argument. The refusal is therefore honest rather than temporary
scaffolding: even after T12, writing into a branch you are not on would mean copying a parked file into
the live database mid-call — a switch with no approval card and no safety backup. One state is writable,
forever.

It also means the ref's whole job today is **to convert H1–H3 from a silent wrong write into a refusal**,
which is precisely what the note asks for. The user's third sentence ("propose the user if he wants to
open an existing open draft or a new branch") is what the refusal text does, in the tool result the
agent has to read before it can reply.

### 4.4 The refusal texts

Repo style: name the fix, not the mistake, and put the numbers in.

```
snapshot:s-… (Draft 7 — "After Tighten Act II") is a saved draft and never changes.
Two ways to write there: branch from it — story_history action=branch, ref=snapshot:s-…,
name=<a short name> — then switch to that branch; or, if these changes belong to what you are
writing now, I can stage them on main · open draft instead. Say which.
```

```
lion-arc · open draft is another branch's working state, and only the branch you are working on
can be written to. Switch to it first (the app asks the user to approve a switch), or make these
changes on main · open draft.
```

```
There is no draft or branch called 'Draft7' in this project. story_history action=list shows the
refs: snapshot:<id> for a saved draft, branch:<id> for a branch's open draft.
```

Nothing in these is a rule about behaviour; each is a fact (what the thing is), the numbered fix, and
the alternative. An agent that relays one of them has said the right thing to the user without a
sentence of description to remember.

### 4.5 Where the agent learns what the user has open

- **Now (T11):** nowhere, and it does not need to. A write is either on the head — true by default —
  or refused. The ref arrives because *the user typed one* ("this belongs in Draft 7"), which is
  exactly the case the refusal is for.
- **T13:** the merge workspace docks the chat (§12) and the reader may too. When it does, the page
  attaches the ref as a chat attachment (`kind: "draft"`, `id: "snapshot:…"`, `label: "Draft 7"`) — the
  mechanism in A9 already carries it into the system prompt with no new plumbing, and `build_bootstrap`
  gains no sentence: the existing line ("The user attached these parts of the app…") covers it.
- **T12:** the approval card is what turns "branch from it" and "switch" into one click. Until then the
  refusal names the UI action, which exists (`history-dialogs.js`).

### 4.6 Not relied on

The `chmod 0444` on snapshot files (A7) protects nothing an agent can reach, and should not be
described as a guard. It stays because it stops a *human* mistake and an accidental `sqlite3` open.

Findings:

- **F-H3.1** There is no read-only draft for the agent to write to and nothing to block at the file
  level. The real defect is an unnamed write target; §4.1 H1–H3.
- **F-H3.2** Every write tool takes `ref`; `writable()` answers with the project path or with a refusal
  that names the fix. One module, one message, no description prose.
- **F-H3.3** Every write result names the state written (`"on"`), so a successful write is never
  ambiguous either.
- **F-H3.4** No client-side "what's open" state, in any form (option B). A tool's answer stays a
  function of its arguments.

---

## 5. The ref, one more time, as the agent sees it

```
project   the story: a slug or a folder. "projects/<slug>".
ref       a state of that story:
            omitted, or "branch:<current>"   the open draft you are working on (writable)
            "snapshot:<id>"                  a saved draft (read-only, never changes)
            "branch:<id>"                    another branch's open draft (read-only from here)
          A bare id is a saved draft, as in the HTTP routes.
```

Three rules that keep it from becoming prose in eleven places:

1. **The property is a constant.** `REF_PROPERTY` is defined once and merged into each schema; four
   copies of a description drift, one cannot.
2. **The resolver is one function per mode** (`readable`, `writable`). A tool that wants a state calls
   one of them; a tool that wants a project passes the path straight through.
3. **The words are the parent spec's.** §12 of `spec-draft-versioning.md` settled that the sides are
   named, never owned, and the same is true of a state: an error never says "mine"/"theirs", it says
   `main · open draft` and `Draft 7`. `session._side_short` (`core/history/session.py:554`) already
   builds those words for the merge workspace; reuse the phrasing, do not invent a second.

**`load` on another state, and its size (D2).** An unscoped `story_load` is already held to the response
budget: past it, trailing sequences collapse to `scene_count` and `detail` names the calls that expand
them (`tools/story_load.py:484-510`); a scoped `act=`/`sequence=` request is unbudgeted on purpose, being
an explicit request. So `ref` adds a copy and no new size hazard. The description still owes the agent
the *choice*: for another state, `diff` is usually the cheaper first question, and a whole map is the
largest answer this tool gives.

---

## 6. `story_history` — the whole surface

One module, five actions in T11. Two more (`switch`, `delete_*`) are T12, because they replace the live
database or remove history and both need the approval card (`Notes.md` T11: *"`switch` is not safe to
expose as an agent action before T12"*).

| action | arguments | returns | cost, measured |
|---|---|---|---|
| `list` | `project`, `branches: bool` (default false) | the current branch and its saved draft, the drafts, the other branches with a one-line tip | 5.6k chars / 13 ms with `store.list_branches`; 7.8k / 69 ms with the graph (§6.2) |
| `diff` | `project`, `a`, `b`, `view: entity\|script`, `detail?: item key` | the items between two states, counted by kind; one item's values on request | 2.9k chars for 24 items; **116k if the whole `diff.compare` is returned** (§6.3) |
| `read` | `project`, `ref`, `entity_type`, `id` (`entity_type=scene` for a scene's script) | one entity's fields and sections, or one scene's composed text, from any state | one entity ≈ `story_retrieve`'s cost; the whole script is 80k (§6.4) |
| `commit` | `project`, `label?`, `note?` | the new saved draft; refuses when nothing changed | 33 ms, and 411 chars for the returned row (§6.5) |
| `branch` | `project`, `ref`, `name` | the new branch, its head parked, and how to start writing there | 14 ms, 184 chars (§6.6) |

### 6.1 Why these five and not the routes

`switch`, `delete_branch`, `delete_snapshot` exist over HTTP and are one-line wrappers away — but a tool
call has no confirmation step until T12, and a switch silently replaces the database the user is editing.
`rename_branch` is left out for a duller reason: it changes nothing an agent would be asked to do, and
`branch` already takes a name.

### 6.2 `list` — compacted by default, with the reason in the numbers

A stored draft row is 491 characters (A15) because it carries `fingerprint`, `counts` and
`schema_version` — three things an agent has no use for and one (`counts`) that is a whole entity
census. `list` therefore returns, per draft: `ref`, `label`, `seq`, `created_at`, `parents`, and nothing
else — about 140 characters. Per branch: `id`, `name`, `is_current`, `saved_draft` (its ref and label),
`head` (`changed: true/false`).

- **The current branch's head is free** (one fingerprint, `store.head_state`). Every *other* branch's
  head costs a copy of its parked file (69 ms for four branches in A14), so `branches: true` is opt-in
  and says so in the result: `"head": {"changed": true}` only where it was asked for and paid for.
- **Paging:** newest 12 drafts per branch, plus `earlier: 7` and the exact call that expands it
  (`limit=30`). 12 drafts × 140 chars × 4 branches ≈ 6.7k characters — under a fifth of the budget even
  on a project with history a hundred saves deep.
- The graph summary is reachable (`branches: true`) because "which branch is ahead" is a question an
  agent will be asked, and `graph.summary` already answers it with `picked_from` edges; the tool does
  not re-derive it.

### 6.3 `diff` — the one payload that cannot be returned whole

Measured on the demo between two of its own saved drafts (A13): **116,260 characters**, against a
35,000-character budget. Returning `diff.compare` raw would spill on every call and hand the agent a
preview of the thing it asked for — the failure `core/budget.py` exists to prevent.

The cause is the script block: it carries both sides' **full composed text for every scene**, changed or
not (80,263 of the 116k). So:

- the default answer is **the item list** — `key`, `kind`, `type`, `id`, `name`, and the status of the
  entity it belongs to (`added`/`removed`/`changed`/`unchanged`, which is what a two-way diff can say) —
  plus counts by those four, 2.9k chars for 24 items. `conflict` is a **three-way** word and does not
  appear here: a two-way diff cannot know whose change it is, and a tool that claimed otherwise would be
  guessing;
- `detail=<item key>` returns that one item's two values, and for a section or a scene's text a
  `difflib` line diff, not both sides;
- `view=script` filters the items to scenes and adds each scene's placement change (`moved` from →
  to), still without the text;
- the tool never returns an entity's unchanged content, and there is no flag to ask for it: an agent
  that wants a scene's text uses `read`, which is one entity and one state.

`detail` takes the **same keys `story_merge` selects with** (`field:character:kael:name`,
`section:scene:x:Content`, `order:scene:seq-y`, `entity:scene:z`). One vocabulary, two tools; an agent
that has learned to expand a diff item has learned to select a merge item.

### 6.4 `read` — why scenes, not the script

The parent spec (§11) settled on "entity or script content from any scene, not the full script at
once", and A13 shows why: 15 scenes compose to 80k characters. `read` takes `entity_type` + `id` and
reuses the existing readers through `readable()`:

- an entity → the same shape `story_retrieve` returns, from the state's project path;
- a scene's script → the composed heading + `Content`, which needs one small core change:
  `diff._text` is private (`core/history/diff.py:208`) and is the only composer that works from a state's
  entities. T11 makes it public as `diff.scene_text(entities, scene_id)` and calls it — the alternative
  is a second heading composer in a tool, which is how two composers drift.

There is deliberately **no `read` of a whole script**: a 15-scene project is already 80k, and an agent
asked "how does Draft 7 read" is better served by `diff` (what changed) than by a wall of text.

### 6.5 `commit` — the one write, and it does not change the story

The action is called `commit` for the same reason the button is (A17), and the two commits in the app
are the same shape: one commits a staged draft's changes **into the story**, the other commits the open
draft **as a copy of the story**. In both, the action names the transition — a thing that was prepared
becomes the real thing — and the object says which draft is meant. That is why the qualifier rule of
§2.2 is what makes the shared verb safe rather than confusing.

`store.save_snapshot` refuses when the head's fingerprint equals its saved draft's — the repo's own
guard, and the reason a retried `commit` is harmless. The tool:

- passes `label`/`note` through and returns the `saved_draft` row compacted like §6.2;
- reports `previous`: the ref of the draft it now sits on, so the agent can say "Draft 8, on top of
  Draft 7" without a second call;
- **says what a commit does and does not do.** The head is unchanged (`store._save`): everything in the
  open draft is *already* in the database, and the commit freezes a copy of it as a saved draft. An
  agent that reads "commit" as "apply the changes now" will tell the user their edits only just took
  effect — false, and the exact confusion "Save draft" was renamed to avoid (A17). One sentence in the
  description; no rule.

The one cost of sharing the word, and what covers it: an agent that reaches for the wrong tool fails
loudly and informatively in both directions. `story_draft action=commit` on a saved draft's ref answers
"No open draft: …"; `story_history action=commit` refuses a write aimed at a saved draft with §4.4's
first message. Neither can write the wrong thing.

### 6.6 `branch` — and what it does not do

`store.branch_from` parks a copy of the draft as the new branch's head and creates no live state. The
tool returns the branch, says the head is parked, and says how to write there: *"switch to it in the app
(the branch list on the project card), or ask — switching needs your approval and arrives with it"*. In
T11 that is the only honest answer, and it is one sentence rather than a promise.

### 6.7 Refusals and errors

One translator, shared with the other tools' style: `ValueError` from the core is already written in the
repo's agent-facing voice (`"Nothing has changed since Draft 7. A draft has to be a different state from
the one before it."`), so the handler returns `{"error": str(e)}` and adds nothing. `session.DecisionKeyError`
is T12's, and T11 touches no merge action.

Unknown action, unknown ref, and a draft that is not the caller's project all answer with the list of
what exists — the same courtesy `resolve_project` extends for projects.

### 6.8 Budget for the modules

| | characters | of 21,695 today |
|---|---|---|
| `story_history` (5 actions, one long description) — T11 | ≤ 2,200 | +10 % |
| `story_decision` (2 actions) — T15 | ≤ 700 | +3 % |
| `story_merge` (5 actions) — T16 | ≤ 2,000 | +9 % |
| `ref` added to three tools — T11 | 3 × 180 = 540 | +2,5 % |
| **after T11 + T15 + T16** | | **≈ 27,100 ≈ 6,800 tokens** |

A test pins the total `build_registry()` size, so growth is a deliberate commit and not a side effect.
The numbers in this table are also the argument for splitting the modules: the new tools plus one
property cost together about as much as `story_draft`'s own schema (5,306) — which is what "new module"
means here, and the reason it was chosen over growing tools that are already the largest. Note that all
three stay registered in every mode: a per-project mode cannot filter the registry (§7.3).

---

## 7. `story_merge`, decision support, and the three modes

This section answers D7 and then rewrites §7 of the parent spec's tool list, because the answer changes
what the module is. The merge is **for the person**: they decide, the agent helps them decide and
writes what they ask it to write. An AUTO mode is a mode of the same engine, not a different product.

### 7.1 One principle: authorship is always allowed, execution is gated

- **Authorship** is producing a value, a choice or a selection. It is visible, it is marked with where it
  came from, it is reversible, and it changes nothing on its own.
- **Execution** is turning authorship into a change of the story: committing a staged draft, applying a
  merge, switching branch, deleting a draft.

Today the app is manual for both, and the only gate is the approval card plus the person's word in chat.
Splitting the two is what lets the agent *write a merge decision for you* in manual mode — the thing
this conversation is about — without giving it the ability to land a merge.

Two consequences, both decisions:

1. **The agent may fill in a `custom` value whenever the person asks**, in any mode. The content was
   decided in the conversation; the typing is mechanical. Requiring a second approval click for a value
   the person just asked for is noise, and Apply is still theirs.
2. **A mode changes who may execute.** Never who may author.

**The one code change this needs.** `set_by` today is `default | user | agent-suggested`, and
`UNANSWERED = ("default", "agent-suggested")` (`core/history/plan.py:86`) — a suggestion never makes a
plan ready, which is right. Add a fourth value, **`agent`**, meaning *decided, on the agent's authority*:
it counts as answered, it is recorded in the session, and it is what an AUTO merge and an asked-for
"fill it in for me" both write. Three values already exist and the UI already renders the distinction
(`merge.js:146-147`); this is one more, not a new concept.

### 7.2 The ladder

| mode | the agent may author | the agent may execute | who presses the structural buttons |
|---|---|---|---|
| **manual** (today) | a staged draft; a decision's choice or value, on request | nothing beyond a staged draft that the person approves | the person: Apply a merge, switch, delete. The agent commits a staged draft after the person says yes |
| **semi-auto** | + the selection, + a preview | the preview only | the person: Apply |
| **auto** | everything, with `set_by: agent` | commit, apply, switch, delete — **and the project lifecycle** (§7.7) | nobody — the engine's gates still run (§7.5) |

One setting, not several switches. Two axes ("auto for merges", "auto for commits") multiply into a
matrix nobody can predict, and the person who wants one usually wants the other.

**Scope: per project (settled).** A writer may want a sandbox project on auto and the one they care
about on manual, so the setting is a fact about the project, not about the app. It lives in the
project's own manifest — a `settings` row in `history.db`, next to the branches it governs — read by the
app when it needs it, defaulting to `manual` for a project this feature has never touched. What that costs
is §7.3's subject: a per-project setting cannot decide what tools exist.

### 7.3 Two modules, not one — and the discovery that the mode cannot filter the registry

The parent spec (§11) proposed `story_history` + `story_merge`, five actions each. With §7.1 in place the
split is by *audience*, not by feature area:

| module | actions | available in | why |
|---|---|---|---|
| `story_decision` | `show`, `answer` | every mode | the decision in front of the person: key, code, both values, the base, the entity's context, the items it touches, its dependencies, and each option already named. `answer` writes a choice and/or a value (`set_by: user` or `agent`). ~700 characters. |
| `story_merge` | `start`, `select`, `preview`, `apply`, `suggest` | auto only, as a *capability* | driving a merge: opening sessions, deciding what to bring, landing it. ~2,000 characters. |

**The mode is per project (settled), and that changes how it can be enforced.** The intent was to keep
`story_merge` out of the registry for a project in manual mode, so the schema is not paid for (A2). Three
facts make that impossible:

- The MCP server is **one per app**, not one per project: `create_mcp_server` builds the registry once
  (`app/mcp_server.py:47`), and the host fetches the list at session start.
- Which project the person has open is not known there, and it changes without a restart.
- Therefore a per-project mode **cannot** decide what the tools are.

So the gate moves into the tool body, where it belongs anyway once the mode varies per project:

- `story_merge` is registered whenever the profile allows merges at all, and each of its actions **refuses
  per project**: "this project is in manual mode — you answer decisions with `story_decision`; the merge
  itself is the person's." One refusal, in `story_merge`'s handler, not in five actions.
- A profile that never merges with the agent can still leave the module out entirely, in the Hermes
  profile config — that is the only level at which the tool list is a real choice.
- The 2,000 characters are therefore paid once, for a capability that some project is entitled to use,
  rather than for an action that would always fail.

That reverses §7.3's original reasoning, and the reversal is worth keeping in view: **schema is filtered
by profile, permission by project.** The alternative — make the mode global — buys the schema saving at
the cost of the per-project scope the owner chose, and would mean a sandbox project could not be on auto
while the real one is on manual.

### 7.4 The "fill it in for me" gap: one pattern, two landing places

The observation that matters most in the whole conversation: **manual entity forms cannot ask the agent
to write a field either.** If we build the ability for merge decisions only, we will build it twice, and
the two will drift.

The ability is not actually missing — `story_draft stage(edit)` can set any field, and the card is the
accept (A10). Three things are:

1. **the context.** The chat sends `view`, `entity` and `stats` and nothing else (`chat-app.js:272`). The
   agent does not know which field the person is looking at, nor the half-filled form around it.
2. **the landing.** A staged draft arrives as a card while the form the person is filling still holds the
   old value. Nothing carries the proposed text back into the input.
3. **the gesture.** There is no "write this for me" — only "here is a proposal", which for one field is
   heavier than the person wanted.

So the unified piece is **not a tool**. It is a **context contract**: one payload per thing being
decided, carrying what is being decided, its current value(s) and the surrounding facts, plus a path back
for the answer.

| target | context kind | where the value lands | how it is accepted |
|---|---|---|---|
| a field on a manual form | `field` (entity, field name, current value, the form's other values) | a staged draft with one `edit` op (exists) | the card's Accept, or in-formed |
| a merge decision | `merge_decision` (session, key, both values, base, entity, dependencies) | the session's decision via `set_decision(value=…)` (exists) | the workspace form, marked with `set_by` |

Same gesture, two targets, **no new storage concept**: both place a value the person accepts, and both
already show provenance. That is what makes it cheap to build once — and it is the same contract the
`draft` ref attachment in §4.5 needs, so it is one plumbing job, not three.

### 7.5 What AUTO does not change

The dry run, the validators, the stale-plan guard, the snapshot before apply, the dependency rules and
the parentage rules (`spec-draft-versioning.md` §7.4–§7.9). Those are correctness; the card is consent.
An AUTO merge runs exactly the plan a manual one would.

What AUTO must pay extra for is **reviewability afterwards**: side labels, every decision with
`set_by: agent`, and the restore point labelled "before merge from …". A person who let a merge land
without looking needs to be able to see what it decided and undo it — otherwise AUTO is not a mode, it is
a gamble.

### 7.6 The four merge-execution questions, evaluated

These only exist in auto mode (and in semi-auto for the selection). Each carries a recommendation and the
fact it rests on.

**q1. Does `start` exist, or does `show` open a session on first use?**

Keep `start`, and make it return what `show` returns. `session.start` is 12 ms and writes one row
(`core/history/session.py:299`); `session.show` re-plans on every call (45 ms). Collapsing the two into a
`show` that creates introduces a write behind a read — which every other read in this feature refuses by
design (`listing.summary` and `graph.summary` both never adopt, and the parent spec makes that a rule).
What the agent actually wants is not one call fewer at the start, it is not making two calls in a row:
**`start` returns the session *and* its fresh plan** (items, decisions, `side_labels`, `stale`,
`imprecise_base`), so the pair becomes one.

**q2. Can a suggestion be withdrawn?**

No `clear` action. A suggestion is `set_by: agent-suggested`, which is in `UNANSWERED`
(`core/history/plan.py:86`), so **it can never be applied by accident** — the plan stays unready until
the person answers. The only operation the agent needs is to change its mind, which is another `answer`
over the same key. A clear button in the workspace, if T13 wants one, is a UI call to the same `PUT` with
the default choice; it is not a tool action and not a concept.

**q3. Selection at scale — and the item list is heavier than it looks.**

Plan items carry the *incoming value* for field items, which is why 16 items measure 8,596 characters
(537 each) and a 60-item merge would land at ~32k — the whole budget. Without `value`, an item is ~150
characters (measured). So:

- `show` returns items **without** the incoming value by default (`values: true` to include it), which puts
  a 60-item plan at ~9k;
- `select` takes a **predicate**, not an offset: `all` (every selectable item — the "complete merge" the
  UI offers), `conflicts`, or an explicit key list. Offset paging would invite the agent to walk 60 items
  one page at a time, which is worse for the budget than letting it say "everything bringable";
- the open decisions are always returned in full, because they are what needs thinking about, and there
  are few of them.

**q4. Labels, and how to stop the agent saying "mine" and "theirs".**

The wire values stay `mine` / `theirs` / `custom` — renaming them would invalidate every open session's
stored decisions (parent spec §12). The relay risk is real, so the fix is structural rather than
advisory: **`show` returns each option already named** — `[{key: "mine", label: "Keep alt"},
{key: "theirs", label: "Take from Draft 7"}, {key: "custom", label: "Write your own"}]` — computed from
`side_labels` by the same function that writes the plan's sentences (`session._side_labels`,
`core/history/session.py:565`). An agent that reads labels writes labels. `answer` still takes the key,
because that is what the session stores.

That is a small core addition: one function that renders a decision's options for a reader, shared so the
route, the tool and the plan's own sentences cannot disagree — the same discipline the parent spec already
applies to `side_labels`.

**q5 is answered (settled): context is pushed.** The chat becomes available on the projects page — where
merges happen — so "Ask White Words" on a decision attaches it, exactly as the project page attaches the
open entity today (A9). That makes the attachment the whole mechanism and `show` a refresh rather than the
only way in. The UI cost is one task: `chat-app.js`'s `mount()` currently requires `#/p/<slug>` (A8) and
has to accept the drafts routes too, taking its slug from them.

### 7.7 The project lifecycle — the last unrestricted action

AUTO, as answered, lets the agent take any action: the person who chose it accepted that the model is in
charge of the writing, and deletes it can undo are part of managing a project.

The agent already has the whole lifecycle today, unrelated to history: `story_admin`'s `create_project`,
`list_projects`, `delete_project`, `list_trashed_projects`, `restore_project` (`tools/story_admin.py`).
Verified about the destructive one:

- **`delete_project` is a move, not a delete.** The whole folder goes to `<root>/.story-trash/<slug>_<stamp>_…`,
  so `.story/story.db`, `chat.db`, **`history.db` and every saved draft** travel with it, and
  `restore_project` moves it back (`tools/story_admin.py:243-295`). Nothing is lost, and nothing in
  `history/` needs to know a project was trashed.
- **The trash is never pruned.** No code enumerates `.story-trash` for removal; only `restore_project`
  deletes the emptied slot. A deleted project stays recoverable until the folder is removed by hand —
  worth one clause in the description, and unbounded growth worth knowing about.
- **It resolves fuzzily.** `_delete_project` goes through the same `resolve_project` as everything else
  (`tools/story_admin.py:200-204`), at 75/100. "Delete the children" reaching `save-the-children` is by
  design for reads and is a recoverable mishap here, but it is silent.

None of that touches T11. The recommendation, for T12 rather than now:

1. **Keep it.** It is reversible, the same tool can undo it, and an agent that manages a project set
   needs it — removing it would push a routine clean-up into the person's hands while leaving
   `purge` (which is *not* reversible) available, which is the wrong way round.
2. **Exact slug, or a list, for this one action.** A destructive whole-project call should not be the one
   place the fuzzy matcher decides. `resolve_project` stays as it is for reads; the route layer already
   made this call (exact slug, 404), and the agent's delete is the case that argues for the same rule.
3. **It takes the card like the others**: approval in manual and semi, direct in auto.
4. **Hygiene pass, not now:** `_delete_project`'s docstring still narrates two past behaviours ("Deleting
   used to keep only a copy of story.db and `rmtree` the rest", "It used to demand a typed DELETE …").
   Under the appendix's comment rule those are git log, not comments.

### 7.8 `story_decision` — one answer for both surfaces

The open question: how does one tool serve a merge decision on the projects page and a manual field on a
project page, without becoming two tools and without duplicating `story_draft`?

**The context is shared; the write is not** — because the two writes land in different places, and one of
them already exists and works.

| | merge decision (projects page, workspace) | entity field (project page, form) |
|---|---|---|
| context kind | `merge_decision` — session, key | `field` — entity type, id, field or section, `existing: true/false` |
| what the agent reads | `story_decision show`: live values, base, dependencies, options already named | the attachment, plus `retrieve`/`search` for the surroundings — the entity is one call away, so no new read |
| what the agent writes | `story_decision answer` (choice ± value) → the session's decision | `story_draft stage(edit)` → a proposal on the approval card |
| what the person sees | the workspace form, marked "from White Words" | the card, with Accept |
| what must not happen | the merge applies itself | the draft commits itself |

**Why not `story_decision answer target=field`.** It would be a one-op `story_draft` stage under a second
name: the card is detected from `draft_id` in the result (`app/mcp_server.py:116`), so the action would
either reproduce that result shape exactly — a pure alias — or diverge and confuse the one protocol the
chat already renders. `story_draft` carries the preview, the dry run, the RELAY discipline and the card;
a second entrance to the same machinery buys nothing.

**Why not a merge decision as a staged draft.** A decision is not an op. It is an input to the planner,
checked by the plan, stored in the session, and it can be re-derived whenever the selection changes.
Staging one as a draft op would bypass the merge base, the dependency rules, the executor's order and the
dry run — exactly the machinery the merge exists for.

**The rule the agent needs, one clause in each description:** *the app hands you a decision →
`story_decision`; it hands you a field → `story_draft`.* Not in `SOUL.md`, not in the skill.

**What is genuinely shared, and is built once in T14:**

1. the context payload — `{kind, label, values, reply}`, one shape, two kinds;
2. the provenance rendering both surfaces already have ("from White Words");
3. the accept gesture — a person's click, the card's or the form's.

That is where the coherence lives: not in one tool, in three small shared things. Building it for the
merge alone would give manual forms a divergent second version within a month.

**What this does not cover.** Helping compose a *new* entity by hand. `field` with `existing: false`
covers a field of a creation form; a whole-entity proposal is bulk-create, which `story_draft stage(create)`
already models and the card already shows. If a "write this character for me" gesture is wanted, it is
that, with the same context payload — no third mechanism.

The one thing already settled and not to reopen: **a merge tool call is `plan`, then `apply`, two calls,
not one** (`Notes.md` T11).

---

## 8. Files T11 touches

| File | Change |
|---|---|
| `tools/story_ref.py` | **new.** `REF_PROPERTY`, `readable()`, `writable()`, the three refusals. |
| `tools/story_history.py` | **new.** §6's five actions. |
| `tools/story_draft.py` | `ref` on `stage` only (`commit` and `discard` act on a `draft_id` that exists only on the head, so a ref there would be a second way to say the same thing); the staged-vs-saved clause; `"on"` in every write result. |
| `tools/story_retrieve.py`, `tools/story_search.py`, `tools/story_load.py` | `ref` property; read through `readable()`. Decision D2: these three, or `read` in `story_history` only. |
| `tools/story_backup.py` | one clause: a restore replaces the open draft of the current branch; saved drafts stay. |
| `core/history/diff.py` | `_text` → `scene_text` (public). Nothing else. |
| `app/mcp_server.py` | `TOOL_MODULES` gains two entries; **`/tmp/draft_debug.txt` deleted** (its own commit, per the parent spec §13). |
| `chat/context.py` | **no change in T11.** Its attachment line already carries whatever the client sends (§4.5); T13 passes a `draft` attachment when a read-a-state page docks a chat. |
| `web/js/chat-app.js` | `WRITE_TOOLS` gains `history` (a commit and a branch are writes; a retried commit is refused by the fingerprint guard). |
| `adapters/hermes/assets/skills/ww-scriptwriter/SKILL.md` | the tool-name list; nothing else. |
| tests | §9. |

No core behaviour change: `writable()` needs only `store.get_branch`. That is the payoff from T10's
thin routes, and it is worth keeping: if a rule lives in a route, a tool will have to repeat it.

---

## 9. Tests

- **Registry size** pinned: the total of `build_registry()` in characters, so a schema cannot grow by
  accident (§6.8). Written as a table of per-tool maxima, not one number, so a failure names the tool.
- **Refs:** `readable` on a saved draft returns a project path whose content matches the draft; on the
  current branch returns the project itself (no copy); on a parked head returns a copy that does not
  touch the file. `writable` raises for a saved draft and for another branch, and the message contains
  the two refs a person needs.
- **A write never lands on a draft:** `story_draft action=stage` with `ref=snapshot:<id>` writes no row
  anywhere; the project's `drafts` table is byte-identical after the refusal.
- **`diff` compaction:** the demo fixture's item list is under 4k characters; `detail` on one section
  returns one `difflib` block, not both texts; `view=script` returns scene items only.
- **`list` paging:** a fixture with 30 drafts returns 12 per branch, `earlier: 18`, and `limit=30`
  returns all of them.
- **`commit` refusal:** committing twice with nothing in between returns the core's own sentence, and
  the second call creates no file.
- **`branch`**: the parked head exists, the manifest has the row, and the live `story.db` is unchanged
  (fingerprint before and after).
- **`read`**: one scene's composed text equals what the dashboard composes for the same scene on the
  head — pins `scene_text` to the screenplay assembly.

---

## 10. Decisions for review

**D1. The write gate — settled: option A (§4).** `ref` on the write tools, `writable()` answering with
the project path or a refusal that names both ways forward, and no client-side "what's open" state. Every
write result names the state it wrote (`"on"`); every read result names the state it read (`"state"`,
D2).

**D2. Where "read another state" lives — settled: option (a), with the `state` key.** The choice is what
the agent can *answer* about a saved draft or another branch, and it is asymmetric: two of the three read
tools cannot be rebuilt inside `story_history` without duplicating them.

| the person asks | (a) `ref` on the read tools | (b) `story_history read` only | (c) `ref` on `retrieve` + `search` |
|---|---|---|---|
| "what does Draft 7 say about Mira" | `retrieve ref=snapshot:7` | ✓ | ✓ |
| "how does the farm scene read in Draft 7" | `read` (scene) | ✓ | ✓ |
| "is the mentor mentioned anywhere in `lion-arc`" | `search ref=branch:lion-arc` | **✗** — a state cannot be searched; read entity by entity, or diff | ✓ |
| "how is `lion-arc` structured" (acts, sequences, scenes in order, compact) | `load ref=branch:lion-arc` | **✗** — no structural map for a state; per-entity reads only | **✗** — index, then retrieve |
| "what changed since Draft 3" | `history diff` | ✓ | ✓ |

Cost of each:

| | schema | code | latency |
|---|---|---|---|
| (a) | 3 × ~180–230 = **~600 chars** (0.6 % of 21,695; also +35 % on `search`, which is the smallest schema) | one line per handler: `with readable(project_path, ref) as p:` — each of the three has exactly one `get_db(project_path)` and one `exists()` check (`story_load.py:116,126`, `story_retrieve.py:318,336`, `story_search.py:62,65`) | a copy for a non-current ref: ~7–14 ms, already paid by every diff |
| (b) | 0 — unless `read` grows to cover search and load, which is ~900 chars and a second implementation of both | 0 | 0 |
| (c) | 2 × ~180 = ~360 chars | same as (a), two files | same |

The deciding asymmetry is not the characters, it is what a missing capability does. Under (b) the agent
cannot search or orient in another state, so the honest outcomes are "I can't search a draft" — a bad
answer to a reasonable question — or, worse, an answer read from the **head** and reported as the draft.
That second one is invisible: no error, no refusal, just a wrong answer the person cannot catch. It is
the same failure class as H2 in §4.1, and the whole point of §4 was to convert exactly that into a
refusal.

Under (a) the residual risk is the mirror image — an agent that omits `ref` and reads the head while
believing it read Draft 7 — and it is closable for one key: **every read result carries the state it read
from** (`"state": "main · open draft"`), the read-side twin of `"on"` (§2.4).

**Chosen: (a)**, plus `story_history read` kept for the one thing (a) cannot do — read a state whose ref
the agent was just handed, without deciding which of three tools to ask. That duplication is real and
narrow. (c) was the coherent cheap alternative if the characters had mattered more than `load` on a
branch.

The one hesitation, recorded because it shaped the choice: **`load` is the heaviest answer the app
gives**, and giving it a `ref` looked like giving the agent a way to spend a lot of context on another
state. It is not new: an unscoped `story_load` is already held to the response budget — past it, trailing
sequences collapse to `scene_count` and `detail` names the calls that expand them
(`tools/story_load.py:484-510`), while a scoped `act=`/`sequence=` request is unbudgeted on purpose,
being an explicit request. `ref` adds a copy (7–14 ms) and no new size hazard. What the description
owes the agent is the choice, not a warning: **for another state, `diff` is usually the cheaper first
question**, and a whole map is the largest answer this tool gives. One clause, no rule.

**D3. Wording — settled (§2.2).** "staged draft" / "saved draft" everywhere, no renames of arguments or
tools, no clarification rule in `SOUL.md`. The audit in §2.3 is the to-do list.

**D4. The action's name — settled: `commit`, in both tools.** One word, two objects: `story_draft`
commits a staged draft's changes into the story, `story_history` commits the open draft as a copy of it.
The transition is the same in both (a prepared thing becomes the real thing), the object says which
draft is meant, and §2.2's qualifiers are what keep the object unambiguous. Renaming it to `save` would
have contradicted the UI's own deliberate choice (A17) for a collision that cannot misfire: each tool
refuses the other's ref with a message that names the fix (§6.5). No deviation to record in `Notes.md`
— the parent spec §11 already says `commit`.

**D5. `list` compaction — settled (§6.2).** 12 drafts per branch with `earlier`, and other branches'
change counts opt-in. The alternative is a payload that grows without bound on a real project: a
hundred drafts is ~49k characters of listing (§A15).

**D6. `diff` returns no text by default — settled (§6.3).** Items and counts only; `detail` for one
item. The measurement (116k against a 35k budget) leaves little room to argue.

**D7. Who the merge is for — answered: the person.** The agent helps them decide and writes what they
ask; AUTO is a mode of the same engine. What follows from it is §7: authorship is always allowed,
execution is gated by the mode, and the surface splits into `story_decision` (every mode) and
`story_merge` (auto).

**D8. The mode is per project — settled.** Stored in the project's own manifest (`history.db`), defaulting
to `manual`. It cannot filter the tool registry, because the registry is built once per app and does not
know which project is open — so `story_merge` stays registered and refuses per project instead (§7.3).

**D9. Decision context is pushed — settled.** The chat becomes available on the projects page, where merges
happen, so a decision reaches the agent as an attachment (`merge_decision`) exactly as the open entity
does on a project page (A9). `story_decision show` is then a refresh, not the only way in. Cost: one UI
task, because `mount()` requires `#/p/<slug>` today (A8).

**D10. The four merge-execution questions — recommendations, awaiting your yes (§7.6).** `start` stays and
returns the fresh plan so the first two calls become one · no "withdraw a suggestion", because a suggestion
can never be applied by accident · items go out without the incoming value and `select` takes a predicate
rather than an offset (~150 vs ~537 characters per item) · `show` returns every option already named from
`side_labels`, so the agent cannot relay "mine"/"theirs" to the person.

---

## 11. Task breakdown

Written and ready to implement in `tasks/`:

| file | task | proves |
|---|---|---|
| `tasks/T11-1-story-ref-and-read-side.md` | `story_ref`, `ref` on `load`/`retrieve`/`search`, `state` in results, `diff.scene_text` public | reading any state works, and the result says which state it read |
| `tasks/T11-2-story-history-reads.md` | `story_history` `list`/`diff`/`read` | the demo's diff answers in under 4k characters; `detail` expands one item |
| `tasks/T11-3-story-history-writes.md` | `commit`, `branch`, the write gate on `story_draft`, `"on"` in results, `backup`'s clauses | a write aimed at a saved draft writes nothing; a commit and a branch leave the story alone |
| `tasks/T11-4-the-words-and-the-size-pin.md` | the §2.3 audit, the skill's tool list, `WRITE_TOOLS`, the per-tool size ceilings | the vocabulary holds, and the schema cannot grow unnoticed |
| `tasks/T11-5-remove-draft-debug-write.md` | delete `/tmp/draft_debug.txt` | nothing else changed |

Each is its own commit, tests with it, and the suite green apart from the known pre-existing failure
(`test_no_hermes_imports`; baseline at T11.1 is `2129 passed, 1 failed`).

**After T11**, in this order, because each needs what the one before it proves:

- **T14 — the context contract (§7.4).** One payload shape for a thing being decided, `field` and
  `merge_decision`, plus the path back for the answer; the chat page sends it (A9's `attachments` already
  carry it to the system prompt). Proves: a form and a decision both reach the agent with their values
  and their surroundings, and nothing about the chat had to learn about either.
- **T15 — `story_decision` (§7.3).** `show` and `answer`, with `set_by: agent` added to the answered set
  (§7.1). Proves: a value written by the agent at the person's request counts as decided, is marked as
  the agent's, and lands nowhere until Apply (or a card's Accept, for the `field` target).
- **T12 — the approval card for execution** (already planned): the app executes an approved switch,
  delete or apply; the agent never calls those directly in manual or semi mode.
- **T16 — `story_merge`, auto only (§7.3).** It needs T12's card for semi-auto and the mode filter in
  `TOOL_MODULES`; the tool-list check in `setup.py` reads the same mode, so a filtered registry still
  verifies.

`story_merge`'s own design is §7 plus the surviving questions in §7.6; it needs no second document unless
those answers change the plan→apply protocol.

---

## 12. The schema budget — added while discussing D1 and D2

The question that prompted it: *every turn re-sends 21,695 characters of schema, and scriptwriting is
already context-heavy — is that avoidable?*

**It is not avoidable, and it is not a mistake.** A model request is stateless: the system prompt, the
messages and the tool definitions are replayed on every call, because the model holds nothing between
calls. That is true of every tool-using agent, on every provider, and of MCP hosts (which fetch the tool
list once per session and send it with each turn).

"The agent could get them once and keep them in the session history" is the natural first thought and it
does not help, for two separate reasons. **The history is replayed too** — nothing in a conversation is
sent once, so moving the schemas from the `tools` field into a message moves them, it does not shrink
them, and it makes them permanent in the window instead of a prefix that caching can discount. And the
tool list is not content the model *remembers*: it is the per-request contract that says which calls are
legal and what shape their arguments take, which is what the provider's schema-constrained generation and
argument validation act on. Drop it and the model can neither be guided into a call nor have one
accepted. So "once per session" exists only in three narrower forms: the MCP `list_tools` fetch (saves
network, not tokens), a provider-managed conversation that rebuilds the context server-side (bills the
same), and lazy tool loading where the model *asks* for definitions on demand — the only one that
actually saves window, and a host feature.

Two things also soften the cost, and neither frees the window:

- **Prefix caching** (provider-side): the tool block is a stable prefix, so a supporting provider bills
  and serves it cheaply. It still occupies context.
- **Subsetting** (host-side): the one lever that does free the window, by never declaring a tool. What
  this repo's config surface writes is `agent.disabled_toolsets` and `toolsets` in the Hermes profile
  (`adapters/hermes/setup.py:234-239`) — per profile, not per turn. Where that granularity actually pays
  is separation: a second MCP server (say `ww-history`) which a profile may leave out entirely.

**Where the layer actually sits.** 21,695 chars ≈ 5,400 tokens: **8 % of a 65k window, 17 % of a 32k
one**. `core/budget.py` defaults to a 35,000-character result cap and `adapters/hermes/budget.py` scales
a result budget at 15 % of the window, which is to say this app already designs for roughly a 65k model.
At that size the schema is a floor, not the thing that overflows: one 116,000-character diff result
(§6.3) is **five times the entire tool layer**. Results are where the budget is won or lost; that is
already handled.

**Where the characters are** (measured, `build_registry()`):

| | characters | share |
|---|---|---|
| prose (`description` fields, every level) | 14,839 | 68 % |
| enumerations | 1,213 | 6 % |
| structure (types, required lists, defaults) | 5,643 | 26 % |

So the lever is **not fewer tools** — 11 nouns with an action enum is the cheap shape; one tool per
operation would be ~50 schemas. The lever is prose discipline, and prose is where the hard-won traps
live ("RELAY preview_md VERBATIM"), so the rule is not "write less" but "**spend the words on traps, not
on restatements**". The one clear restatement: `admin` writes its ten-action list twice, 979 characters
in the tool description and 1,113 in the `action` property (2,092 of its 4,988).

**What this means for D1 and D2.** They cost about **720 characters together** (three `ref` properties
plus the write tools'), 3.3 % of today's total — ~180 tokens. That is the right price for refusing a
write aimed at the wrong state (§4), because a wrong-target write costs a re-staging conversation and
worse, a false claim to the user. If the total still feels too large, the answer is a separate hygiene
pass with a measured ceiling — recover the ~1,000 characters of duplication in `admin`, keep the §9 pin
test honest — not skipping `ref`.
