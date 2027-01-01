---
status: now
---

# A thread is reached only by those it's for

Everyone on support can read every thread. [The design](../docs/design.md#who-can-reach-a-thread) keeps each to its reporter, whoever it ever
waited on by name, and those on support who reach all.

- `callers.reaches`, `all` or `tagged`, in a new migration. Whoever is there already gets `all`.
- One check, where a thread is read, listed or written to. Test both sides of each: someone it waited on by name, and someone it didn't.
- `ask-us add --reaches`, `makers.support({ name, reaches })`, and `reaches` in `GET /support`.
- ask-us's own app: whoever is in `ASK_US_MAKERS` reaches all. A new `ASK_US_HELPERS` is for humans who reach what they're tagged in.
- A name can be tagged only once it's on support, which for the app's own humans is at their first request. See if that's in the way.
- [Adding ask-us](../docs/adding-it.md) has one owner who answers: they need `reaches: "all"`.
