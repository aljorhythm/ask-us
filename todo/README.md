# Work items

One file per item, so PRs never conflict over a shared list:

```markdown
---
status: next # now | next | later
---

# A one-line title

The details: what, why, what's known so far.
```

- **See the list:** `ask-us-todo` (grouped by status). `ask-us-todo done` lists finished items
  from git history.
- **Add an item:** a new file, named for the item in kebab-case.
- **Finish an item:** delete its file in the PR that finishes it.
- **Reprioritise:** change `status:`.
