"""Screenplay integration — Fountain parsing via Better Fountain port.

Retained for future "import entities/stats from existing .fountain script" feature.
Not currently consumed by any tool handler. Pure functions only — no DB, no tool imports.
"""

import re
from html import escape

from .constants import FUZZY_THRESHOLD
from .fountain_lexer import parse as fountain_parse, tokens_to_html, trim_character_extension

LOCATION_RE = re.compile(
    r"^(?:INT\.|EXT\.|EST\.|INT\./EXT\.|I/E\.)\s+(.+?)(?:\s*-\s*(?:DAY|NIGHT|DUSK|DAWN|LATER|CONTINUOUS|MOMENTS LATER))?$"
)


_TITLE_FIELD = re.compile(r"^(tl|tc|tr|cc|bl|br):\s")


def escape_tokens(tokens: list[dict]) -> list[dict]:
    """Make lexer tokens safe for `tokens_to_html`, which does not escape what it is given.

    A scene is free text, so `<` in it would become markup. Escaping happens after
    lexing, once Fountain's own `>` syntax has been consumed.
    """
    safe = []
    for token in tokens:
        token = {**token}
        if token.get("text"):
            token["text"] = escape(token["text"], quote=False)
        if token.get("number") is not None:
            token["number"] = escape(str(token["number"]))
        safe.append(token)
    return safe


def render_html(text: str) -> str:
    """A composed screenplay as the Script view shows it: Fountain HTML with scene numbers."""
    tokens = [
        t
        for t in fountain_parse(text)["tokens"]
        if t.get("text") and not _TITLE_FIELD.match(t["text"])
    ]
    return tokens_to_html(escape_tokens(tokens))


def extract_scenes(screenplay_content: str) -> list[dict]:
    """Extract scenes from Fountain content using our Better Fountain port."""
    result = fountain_parse(screenplay_content)
    scenes = []
    current = None

    for token in result["tokens"]:
        if token["type"] == "scene_heading":
            if current:
                scenes.append(current)
            current = {
                "heading": token.get("text") or "",
                "number": token.get("number"),
                "characters": [],
                "location": extract_location(token.get("text") or "") or "",
                "content": token.get("text") or "",
                "content_html": "",
            }
        elif current is not None:
            text = token.get("text") or ""
            if text:
                current["content"] += "\n" + text

            if token["type"] == "character":
                name = (token.get("character") or "").strip()
                if not name:
                    name = text  # Use raw text (preserves extensions like (V.O.))
                if name and name not in current["characters"]:
                    current["characters"].append(name)

    if current:
        scenes.append(current)

    for i, scene in enumerate(scenes, 1):
        scene["id"] = i
        scene["content_html"] = tokens_to_html(result["tokens"])

    return scenes


def extract_location(heading: str) -> str | None:
    """Extract location from scene heading: 'INT. KITCHEN - NIGHT' → 'KITCHEN'."""
    match = LOCATION_RE.match(heading)
    return match.group(1).strip() if match else None


def match_character(name: str, characters: list[dict]) -> str | None:
    """Match dialogue character name to character slug."""
    from rapidfuzz import fuzz, process

    slug_to_name = {c["id"]: c["name"] for c in characters}

    for slug, char_name in slug_to_name.items():
        if name.lower() == char_name.lower():
            return slug

    for slug, char_name in slug_to_name.items():
        if name.lower() in char_name.lower() or char_name.lower() in name.lower():
            return slug

    result = process.extractOne(name, slug_to_name.values(), scorer=fuzz.token_set_ratio)
    if result and result[1] >= FUZZY_THRESHOLD:
        matched_name = result[0]
        for slug, char_name in slug_to_name.items():
            if char_name == matched_name:
                return slug

    return None


def match_location(heading_location: str, locations: list[dict]) -> str | None:
    """Match extracted location to location slug."""
    from rapidfuzz import fuzz, process

    if not heading_location:
        return None

    slug_to_name = {l["id"]: l["name"] for l in locations}

    for slug, loc_name in slug_to_name.items():
        if heading_location.lower() == loc_name.lower():
            return slug

    for slug, loc_name in slug_to_name.items():
        if (
            heading_location.lower() in loc_name.lower()
            or loc_name.lower() in heading_location.lower()
        ):
            return slug

    result = process.extractOne(
        heading_location, slug_to_name.values(), scorer=fuzz.token_set_ratio
    )
    if result and result[1] >= FUZZY_THRESHOLD:
        matched_name = result[0]
        for slug, loc_name in slug_to_name.items():
            if loc_name == matched_name:
                return slug

    return None
