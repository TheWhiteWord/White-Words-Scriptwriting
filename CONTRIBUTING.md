# Contributing

Thanks for wanting to help. This is a small project maintained by one person, so a
short issue describing what you found is often more useful than a large patch.

## Licence of what you send

Contributions come in under the licence the project already uses: **AGPL-3.0-or-later**
(see [`LICENSE`](LICENSE)). You keep your copyright; you grant the project the right to
distribute your work under that licence.

## Sign your commits

Every commit needs a sign-off line certifying the [Developer Certificate of Origin
1.1](https://developercertificate.org) — in short, that you wrote the change, or have
the right to submit it under this licence, and that you are fine with it being
distributed under this licence and recorded in the project's history. It grants no
other rights.

`git commit -s` adds the line from your git identity:

```
Signed-off-by: Your Name <you@example.com>
```

A pull request whose commits are not signed off cannot be merged.

## Larger changes: ask first

Small fix, typo, test, doc — send it. A new subsystem, a rewrite, or anything you
would like to see under your name in the docs: open an issue before you build it, so
we agree on the shape and on the licensing question below.

A substantial contribution may need a **contributor licence agreement**, which allows
the project to keep offering the code under other terms (the commercial licence
mentioned in the README) as well as under the AGPL. Ask before you start; it is a short
document, and it is much easier at the start than after a month of work.

## Before you open a pull request

- `pytest` passes. One test, `tests/test_no_hermes_imports.py::test_no_hermes_imports`,
  fails on a clean checkout for a known reason; leave it as it is.
- `ruff check` and `ruff format --check` are clean on what you touched. The pinned ruff
  version lives in the `dev` extra, and `tasks/` is excluded on purpose.
- A behaviour change comes with a test that would have failed before it — the suite is
  how this project remembers why the code looks the way it does.
