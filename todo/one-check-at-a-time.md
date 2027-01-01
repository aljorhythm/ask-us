---
status: next
---

# An agent can't try several wordings on the check at once

The app's check runs before the thread is locked. An agent can send several answers with the same `after` at once: the first one that passes
goes out, and the others get `newer_entry`. An answer that the check held back in that race isn't kept, so no human sees that it was tried.

Seen in the security review of 2027-01-01, with a check that took longer to fail than to pass. Only an agent that may answer already can do it.

- Either one check at a time for a thread, and the rest wait for it,
- or keep an answer that didn't pass, also when another went out meanwhile.

The second shows a human what was tried. [Taking a thread](../docs/design.md#two-sessions-of-an-agent) doesn't stop it: one session can do it alone.
