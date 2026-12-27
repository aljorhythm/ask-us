---
status: next
---

# Limits: how much one person sends, and wrong passwords

- [The daily limits](../docs/design.md#limits-on-sending), for one reporter and for all of them, with the 429 and `retryAt`.
  The size of one entry is limited already.
- [Wrong passwords slow down](../docs/design.md#whos-who), for the username and for the address they come from. Until then a
  copy shouldn't be reachable from outside.
