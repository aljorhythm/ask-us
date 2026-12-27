---
status: next
---

# `expectedActors`: one name, and a way to say nobody

- One name for who is expected, on the entry, the thread and the table: the code says `next` and `expectedNextActors`.
  Best before anything calls the API.
- [Nothing is owed](../docs/design.md#nothing-is-owed): an empty `expectedActors`, from support that may answer. Until then a
  thread that ends in "thanks" waits on support for good.
