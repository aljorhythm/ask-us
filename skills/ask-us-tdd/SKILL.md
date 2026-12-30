---
name: ask-us-tdd
description: Test-driven development in ask-us — failing test first, smallest change to pass, then refactor — and which test level to use (a rule, the store, the HTTP API). Use for any code change in ask-us (features, fixes, refactors, removals), or when deciding where a test belongs.
---

# ask-us TDD

Every change starts with a test that fails for the right reason. Keep everything simple.

## When to use

Any change in `src/`. Not for docs, work items or config: verify those by running them, and say how in the PR.

## Pick the level

Use the lowest level that can show the behaviour.

- **A rule** (who may view, who it waits on, what needs approval): a plain function and a plain test, with no database.
- **The store:** against a real Postgres in memory (PGlite), never a mocked query.
- **The HTTP API:** a request in and a response out, with no port. What a caller must not see is tested here.

## The loop

One behaviour per cycle.

1. **Red:** write one test that states the behaviour in the design's words. Run it and see it fail for the missing
   behaviour, not for a typo or an import.
2. **Green:** the smallest change that passes. No options or abstractions the test doesn't need.
3. **Refactor** with the tests green. Delete what is no longer used.
4. **Check:** `ask-us-check`, and quote the result.

## Rules

- **Test both sides of every permission:** the actor who may, and the one who may not. For anything a reporter can reach,
  also another reporter, and an entry they can't view.
- **Fakes, not mocks.** What the code depends on is passed in, such as the clock or `check`, so a test hands it a small fake.
- **No internet in tests.**
- **Parse, don't assert types.** ESLint bans type assertions, in tests too.
- **Removing a feature counts too:** change a test to expect its absence, watch it fail, then delete the code.
- **Changing behaviour:** update the test first, watch it fail, then change the code.
- **Be honest:** if code was written before its test, say so and add the test straight away.

## Test style

- Name tests as behaviours: "a reporter never sees an entry that was held".
- Assert on plain data (`toEqual`), with expected values worked out by hand.
- Name nobody's app. The people are Mina (a reporter), helper (an agent) and Sam (a human on support).
