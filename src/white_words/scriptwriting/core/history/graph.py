"""What the branch graph draws: branches, drafts, parents, and each head's tip.

`store.list_branches` is nearly the whole payload — branches with `is_current`, and
drafts with `parents`. What it cannot say is where each branch's WORKING state sits
relative to its last saved draft, because only the current branch's head is a
project path: every other branch's head is a parked file, and answering for it
costs a copy of that file.

So this is the one place that pays for all of them, and the landing-page listing
(which pays for nothing) does not use it.
"""

from __future__ import annotations

from contextlib import ExitStack
from pathlib import Path

from . import diff, fingerprint, store, view

# §7.9's cherry-pick records no parent, and a "picked from" edge is in the session
# rows instead: an applied session's source is what the dashed edge points at, and the
# draft it landed in is what the edge points from.
_PICKED = (
    "SELECT target_branch_id, source_ref, baseline_snapshot_id, source_snapshot_id "
    "FROM merge_sessions WHERE status='applied'"
)


def summary(project_path: Path) -> dict:
    """Branches, drafts and per-branch tips. Never adopts: a project with no
    manifest has no graph, and a read must not create one."""
    if not store.history_path(project_path).exists():
        return {"branches": [], "snapshots": [], "current": None, "picked_from": []}

    listed = store.list_branches(project_path)
    tips = {
        branch["id"]: _tip(project_path, branch, listed["snapshots"])
        for branch in listed["branches"]
    }

    return {
        **listed,
        "current": next((b["id"] for b in listed["branches"] if b["is_current"]), None),
        "head": tips,
        "picked_from": _picked_from(project_path, listed),
    }


def _tip(project_path: Path, branch: dict, saved: list[dict]) -> dict:
    """One branch's head: its saved draft, whether it moved, and by how many items.

    A clean head costs one fingerprint. A dirty one costs a copy of the head and a
    diff — 11 ms for the live database, 20 ms for a parked file on the fixture.
    """
    base = next((s for s in saved if s["id"] == branch["base_snapshot_id"]), None)
    if base is None:
        return {"draft": None, "changed": False, "changes": 0}

    with ExitStack() as stack:
        head = (
            project_path
            if branch["is_current"]
            else stack.enter_context(view.head_view(project_path, branch["id"]))
        )
        if fingerprint.of_project(head) == base["fingerprint"]:
            return {"draft": base, "changed": False, "changes": 0}
        saved_view = stack.enter_context(view.project_view(project_path, base["id"]))
        return {
            "draft": base,
            "changed": True,
            "changes": len(diff.compare(saved_view, head)["items"]),
        }


def _picked_from(project_path: Path, listed: dict) -> list[dict]:
    """Applied cherry-picks: the dashed "picked from" edges (§7.9).

    Both ends name a draft, and neither follows a branch's tip. The head of the edge is
    the draft the branch saved after the merge — a later merge that takes the rest is a
    parent of its own draft, so it does not erase this one. The tail is the draft the
    work came from: the source draft itself, or, when the source was a branch's open
    draft, the first draft that branch saved afterwards. A merge's edge therefore stays
    where the merge happened, however much either branch saves later.

    The edge is dropped when the draft it points into carries the source as a parent:
    the solid join already says it. A pending parent (a merge declared whole, not yet
    saved) draws its own dashed edge to the tip, and the client drops one of the two
    when they name the same pair.
    """
    import json
    import sqlite3

    parents = {s["id"]: s["parents"] for s in listed["snapshots"]}
    known = set(parents)
    base = {b["id"]: b["base_snapshot_id"] for b in listed["branches"]}
    by_branch: dict[str, list[dict]] = {}
    for draft in listed["snapshots"]:
        by_branch.setdefault(draft["branch_id"], []).append(draft)

    def first_save_after(branch: str, draft_id: str | None) -> str | None:
        """The branch's first draft saved after `draft_id`, or None when there is none.

        `draft_id` can belong to another line: a branch starts from a draft of the branch
        it was made from, and until it saves, every draft of its own comes after that one.
        An id no longer in the manifest is unknown, and the caller decides what to draw.
        """
        own = sorted(by_branch.get(branch, ()), key=lambda d: d["seq"])
        seq = {d["id"]: d["seq"] for d in own}
        if draft_id in seq:
            return next((d["id"] for d in own if d["seq"] > seq[draft_id]), None)
        if draft_id in known:
            return own[0]["id"] if own else None
        return None

    def taken_from(source: dict, stored: str | None) -> str | None:
        """The draft a merge's work came from, or None for a branch's open draft.

        A snapshot source is that draft. A branch source records the draft it was at
        when the merge applied, if that draft was the whole of what it had; otherwise
        the work only reached a draft at that branch's next save, and the edge follows
        it there. A row with neither (recorded before this was kept) falls back to the
        same next-save rule, and to the branch's tip while nothing has been saved.
        """
        if stored:
            return stored
        if source.get("kind") != "branch":
            return source.get("id")
        return first_save_after(source["id"], source.get("base_snapshot_id"))

    conn = sqlite3.connect(f"file:{store.history_path(project_path)}?mode=ro", uri=True)
    try:
        rows = conn.execute(_PICKED).fetchall()
    except sqlite3.Error:
        return []
    finally:
        conn.close()

    picks = []
    for branch, source_ref, baseline, stored_source in rows:
        source = json.loads(source_ref)
        anchor = first_save_after(branch, baseline) or base.get(branch)
        if source.get("kind") == "snapshot":
            if source.get("id") in (parents.get(anchor) or ()):
                continue
            if baseline is None and source.get("id") in _lineage(base.get(branch), parents):
                continue  # recorded before the landing draft was kept: the lineage is all we know
        picks.append(
            {
                "branch": branch,
                "draft": anchor,
                "source": source,
                "from": taken_from(source, stored_source),
            }
        )
    return picks


def _lineage(start: str | None, parents: dict[str, list[str]]) -> set[str]:
    """`start` and every draft it descends from."""
    seen: set[str] = set()
    stack = [start] if start else []
    while stack:
        draft = stack.pop()
        if draft not in seen:
            seen.add(draft)
            stack.extend(parents.get(draft, []))
    return seen
