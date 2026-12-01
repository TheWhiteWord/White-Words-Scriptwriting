# White Words

Standalone local app for story/screenplay development.

## Install

Python 3.11+ and pipx (`sudo apt install pipx`, or `brew install pipx`).

```
pipx install git+https://github.com/TheWhiteWord/White-Words-Scriptwriting
white-words --install-desktop     # icon in the desktop app grid
white-words --uninstall-desktop   # remove it again
```

Development, from a clone: `pip install -e .`

## Update

```
pipx upgrade white-words-scriptwriting
```

## Run

white-words --root <projects root>

Without `--root` the projects root is `~/white-words-studio`, the folder the
White Words apps share, so a second app can open the same projects. The app's
own settings (port, token, response budget) stay in `~/.config/white-words`.

The server stops on its own a few seconds after you close the last browser tab.
`--no-idle-exit` keeps it running.

## The demo project

The app ships with a demo: **The Wizard of Oz**, a complete project with a full draft
history, two merged branches and one merge left open. The first time you open the app it
is there, under `~/white-words-studio/projects/demo`, and it opens like any other
project. Play with it, edit it, rename it, delete it — it is yours.

```
white-words seed-demo --restore
```

That puts it back the way it shipped: a demo you have changed, or one you have deleted.
Your other projects are never touched, and a demo you delete stays deleted until you run
this. `--root <dir>` uses a different projects root, the same flag the app takes.

## Tests

pytest

## Using with Hermes

Prerequisites: Hermes Agent v0.22.5+ installed and on PATH; a working model/provider in the default profile (so cloning produces a usable profile).

1. Start the app: `white-words --root <projects root>` (default port 8731, 127.0.0.1 only).
2. Run `white-words hermes setup` (idempotent; `--dry-run` to preview, `--profile NAME` to change profile). This creates the `ww-scriptwriter` profile (shown as "WW Scriptwriter"), writes SOUL.md and the skill, distributes the token, and registers the MCP server `ww-script`.
3. Start Hermes with the profile:
4. **Host gateway must be running as a service** (so the app's agent API is reachable even when the Hermes desktop is closed): `hermes gateway install` (user-level) or `sudo hermes gateway install --system`. The app never manages the gateway lifecycle.
   - CLI: `hermes -p ww-scriptwriter chat`
   - Desktop: select the "WW Scriptwriter" profile (supported).
4. If the app was not running when Hermes started, start it and run `hermes mcp test` or restart Hermes; tools appear as `mcp__ww_script__load` and so on.
5. Diagnostics: `white-words hermes status` (exit code non-zero on any failure).

Security: the app binds to 127.0.0.1 only; `/mcp` requires a bearer token (constant-time check) and rejects unexpected Host headers. The token is stored with 0600 permissions in the app config dir and written to the profile `.env` as `WW_SCRIPTWRITER_TOKEN` (never printed). The browser UI/API are token-free and read-only.

## Chat

The dashboard has an in-app chat panel (drawer) that talks to the story agent through the app, so Hermes Desktop is not required for day-to-day work. The browser never talks to Hermes directly; the app holds the API key server-side and forwards requests.

Requirements: run `white-words hermes setup` (idempotent). Setup now also enables the API server for the `ww-scriptwriter` profile on a dedicated port (default 8642, override via `WHITE_WORDS_HERMES_API_PORT`), creates an API key stored 0600 in the app config dir and written to the profile `.env` as `API_SERVER_KEY` (never printed), and applies a conservative toolset: the agent has no terminal/file-system write tools by default and web search/fetch is disabled. The owner can change toolsets in the profile config.

Starting the agent: use the "Start agent" button in the chat panel (or the fallback CLI command `hermes -p ww-scriptwriter gateway start`), which waits up to 15s for the API to become ready. Autostart is off by default (`WHITE_WORDS_AGENT_AUTOSTART=1` to enable). `white-words hermes status` now also reports API server reachability/auth and that the model id matches the profile. The app never kills a gateway it did not start.

What the agent can do: read/query project data via the `story` MCP tools (load, search, get entity, etc.) and stage/commit changes through the drafts protocol (it asks for approval before committing). What it cannot do by default: run shell commands, write files, or search/fetch the web. Chats are stored per project in `<root>/projects/<slug>/.story/chat.db` (separate from `story.db`); conversations and the last-open conversation per project are restored across reloads and app restarts. Partial replies cancelled mid-stream are kept and marked. A "Project updated / Refresh" banner appears after a committed change.

## Writes from the browser (the one exception)

The browser UI is read-only **except** the scene script editor: `PUT /api/projects/{slug}/scenes/{scene}/script`. A person editing a script is the approval, so this path writes directly through `core.writes` (via `core/manual_edits.py`) instead of staging a draft. It sits behind the same middleware as every other non-GET request (localhost Host, own/absent Origin, `X-White-Words: 1`); there is no second auth model. A save carries a content hash and is refused with 409 if the scene changed since it was loaded. Agent writes still go through drafts and `/mcp`.

## Layout

- `src/white_words/scriptwriting/core/` engine (no framework imports)
- `src/white_words/scriptwriting/app/` HTTP server, config, routes, launcher
- `src/white_words/scriptwriting/adapters/hermes/` Hermes adapter (setup, status, MCP registration)
- `src/white_words/scriptwriting/tools/` tool modules
- `src/white_words/scriptwriting/web/` static UI

The distribution is `white-words-scriptwriting` and the command is `white-words`.
`white_words` is a namespace and deliberately has no `__init__.py`: a second app
in the family ships as `white_words.film` from its own repository and
distribution, without taking a top-level import name of its own. What the apps
share is the story data, not this code.

`docs/` is design material and `tasks/` holds historical artefacts; the suite
does not collect `tasks/`.

## Licence

White Words is free software under the **GNU Affero General Public License, version 3
or later** (`AGPL-3.0-or-later`); the full text is in [`LICENSE`](LICENSE).

    Copyright (C) 2026 TheWhiteWord

    This program is free software: you can redistribute it and/or modify it
    under the terms of the GNU Affero General Public License as published by
    the Free Software Foundation, either version 3 of the License, or (at your
    option) any later version.

    This program is distributed in the hope that it will be useful, but
    WITHOUT ANY WARRANTY; without even the implied warranty of
    MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the GNU Affero
    General Public License for more details.

In plain words: you may use, study, change and redistribute this software, and you
may charge money for doing so. What you may **not** do is take it closed — a fork
you distribute, or a changed version you let people use over a network, has to
offer its source under the same licence. That network clause is the one difference
from the GPL: running this as a hosted service counts as distribution.

Your own work stays yours. Stories, projects and databases you create with White
Words are not covered by this licence, and nothing here claims any rights over
them.

If you want to build something on this code that the licence does not allow — a
closed product, or a hosted service without publishing your changes — get in touch
about a commercial licence.

Contributions are accepted under the same licence, with a sign-off; see
[`CONTRIBUTING.md`](CONTRIBUTING.md).
