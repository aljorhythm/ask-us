---
status: now
---

# The first loop: ask, find, answer, hear back

The smallest thing that works from end to end, over HTTP, from [the design](../docs/design.md):

1. The app starts a thread for a reporter (`POST /threads`).
2. Support finds it (`GET /threads?expectedActor=me`) and reads it.
3. Support answers (`POST /threads/:id/log`), and the reporter is next.
4. The reporter finds the answer with the same request, and sees nothing they can't view.

In it: the tables and their migration, keys for the app and for support, `view`, and `next` worked out after each entry.
Not yet: the gate (an agent's answer is always held), passwords, limits, the proxy and the client.
