"""The branch graph's "picked from" edges: partial merges only, and per draft.

A merge that took everything is an applied session too, but the draft the branch saves
next carries its source as a parent, and the graph draws that as a solid edge. Listing it
as a pick as well drew every merge twice.

The edge hangs on the draft the merge landed in, not on the branch's tip: a first merge
that took one item and a second that took the rest are two different facts about two
different drafts, and hanging both on the tip made the second one erase the first.
"""

import pytest

from white_words.scriptwriting.core.history import graph, session, store
from white_words.scriptwriting.core.writes import edit_entity

NAME = "field:character:kael:name"
OTHER = "field:character:mira:name"


@pytest.fixture
def project(fixture_path):
    """`main` and `side`, the side carrying two changes so one can be left behind."""
    store.adopt(fixture_path)
    root = store.head_state(fixture_path)["branch"]["base_snapshot_id"]
    store.branch_from(fixture_path, root, "side")
    store.switch(fixture_path, "side")
    edit_entity(fixture_path, "character", "kael", {"name": "Kael On Side"}, "side")
    edit_entity(fixture_path, "character", "mira", {"name": "Mira On Side"}, "side")
    store.save_snapshot(fixture_path, "Side 1")
    store.switch(fixture_path, "main")
    return fixture_path


def _side(project):
    return next(
        s["id"] for s in store.list_branches(project)["snapshots"] if s["label"] == "Side 1"
    )


def _apply(project, *, selection):
    """Merge `side` into `main` taking `selection`, and return the source draft id."""
    side = _side(project)
    started = session.start(project, "main", {"kind": "snapshot", "id": side}, selection=selection)
    session.apply(project, started["id"])
    return side


def test_a_merge_that_leaves_work_behind_is_a_pick_from_the_branch(project):
    """Nothing is saved after it yet, so the only draft to point from is the last one."""
    side = _apply(project, selection=[NAME])

    picks = graph.summary(project)["picked_from"]

    assert [(p["branch"], p["draft"], p["source"]["id"]) for p in picks] == [
        ("main", store.head_state(project)["base"]["id"], side)
    ]


def test_a_pick_hangs_on_the_draft_the_merge_landed_in(project):
    side = _apply(project, selection=[NAME])

    merged = store.save_snapshot(project, "Took the name")

    [pick] = graph.summary(project)["picked_from"]
    assert (pick["draft"], pick["source"]["id"]) == (merged["id"], side)
    assert side not in merged["parents"]


def test_a_pick_survives_a_later_merge_that_takes_the_rest(project):
    """The bug this is for: the complete merge used to erase the partial one."""
    side = _apply(project, selection=[NAME])
    first = store.save_snapshot(project, "Took the name")

    _apply(project, selection=[OTHER, NAME])  # the name is already ours; both are covered
    second = store.save_snapshot(project, "Took the rest")

    picks = graph.summary(project)["picked_from"]
    assert [(p["draft"], p["source"]["id"]) for p in picks] == [(first["id"], side)]
    assert side in second["parents"]


def test_a_merge_that_took_everything_is_a_pick_only_until_its_parent_is_saved(project):
    side = _apply(project, selection=[NAME, OTHER])

    assert [p["source"]["id"] for p in graph.summary(project)["picked_from"]] == [side]
    assert graph.summary(project)["branches"][0]["pending_merge_parents"] == [side]

    merged = store.save_snapshot(project, "Merged")

    assert side in merged["parents"]
    assert graph.summary(project)["picked_from"] == []


def test_a_pick_whose_landing_draft_is_unknown_falls_back_to_the_branch(project):
    """A session recorded before the landing draft was kept reads as it always did."""
    side = _apply(project, selection=[NAME])
    store.save_snapshot(project, "Took the name")
    conn = store.connect(project)
    try:
        conn.execute("UPDATE merge_sessions SET baseline_snapshot_id=NULL")
    finally:
        conn.close()

    [pick] = graph.summary(project)["picked_from"]

    assert pick["draft"] == store.head_state(project)["base"]["id"]
    assert pick["source"]["id"] == side


def test_a_pick_from_an_open_draft_moves_to_the_draft_that_branch_saves(project):
    """The source side moves too: once that branch saves, the taken work is in a draft."""
    store.switch(project, "side")
    edit_entity(project, "character", "kael", {"name": "Unsaved On Side"}, "side")
    store.switch(project, "main")
    started = session.start(
        project, "main", {"kind": "branch", "id": "side"}, selection=[NAME, OTHER]
    )
    session.apply(project, started["id"])

    [pick] = graph.summary(project)["picked_from"]
    assert (pick["source"]["kind"], pick["from"]) == ("branch", None)

    store.switch(project, "side")
    saved = store.save_snapshot(project, "Side 2")
    store.switch(project, "main")

    [pick] = graph.summary(project)["picked_from"]
    assert pick["from"] == saved["id"]
    assert pick["source"]["kind"] == "branch"


def test_the_tail_stays_on_the_save_that_froze_the_work(project):
    """A later save on the source branch must not steal the edge.

    The merge took what was in that branch's open draft; the first save afterwards is
    where that work first existed as a draft, and it stays there whatever is saved later.
    """
    side1 = next(
        s["id"] for s in store.list_branches(project)["snapshots"] if s["label"] == "Side 1"
    )
    store.switch(project, "side")
    edit_entity(project, "character", "kael", {"name": "Kael Unsaved"}, "side")
    store.switch(project, "main")
    started = session.start(
        project, "main", {"kind": "branch", "id": "side"}, selection=[NAME, OTHER]
    )
    session.apply(project, started["id"])
    store.save_snapshot(project, "Main: took it")

    store.switch(project, "side")
    frozen = store.save_snapshot(project, "Side 2")
    edit_entity(project, "character", "kael", {"name": "Kael, changed again"}, "side")
    store.save_snapshot(project, "Side 3")
    store.switch(project, "main")

    [pick] = graph.summary(project)["picked_from"]
    assert pick["from"] == frozen["id"]
    assert pick["from"] != side1  # not the draft the branch was at when the merge began


def test_a_pick_from_a_saved_branch_tail_stays_on_that_draft(project):
    """Merging from a branch that had already saved takes exactly that draft."""
    side = _side(project)
    started = session.start(
        project, "main", {"kind": "branch", "id": "side"}, selection=[NAME, OTHER]
    )
    session.apply(project, started["id"])
    store.save_snapshot(project, "Main: took it")

    [pick] = graph.summary(project)["picked_from"]
    assert pick["from"] == side

    store.switch(project, "side")
    edit_entity(project, "character", "kael", {"name": "Kael, later"}, "side")
    store.save_snapshot(project, "Side 2")
    store.switch(project, "main")

    [pick] = graph.summary(project)["picked_from"]
    assert pick["from"] == side
