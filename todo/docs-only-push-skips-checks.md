---
status: later
---

# A docs-only push to `main` skips the code checks

A pull request that changes only documentation (`*.md`, `todo/`, `docs/`) runs the documentation checks and
skips the code checks. A push to `main` doesn't: the step that decides runs only on a pull request, so the
merge of a docs-only pull request runs every code check again. 8 of December 2026's 33 pushes to `main`
were docs only, about 10 billed minutes.

- **Do:** decide "docs only" on a push to `main` too, and skip the same steps. Check still reports.
- **Compare with the last commit whose run on `main` passed, not with the push alone.** A waiting run on
  `main` is replaced by a newer one, so a docs push can replace a code push that was never checked.
- **`main` stays green:** the code is the same as the commit before it, which was tested. A push that changes
  any code runs everything, as now.
- It is small here. Do it when the workflow is next changed, not as its own push.
- **Done when** a docs-only push to `main` shows Check passing without the code checks, and a code push after
  it runs them all.
