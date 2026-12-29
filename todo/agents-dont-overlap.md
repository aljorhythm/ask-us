---
status: later
---

# Two agents never work on the same thread at once

Two replies can't both go out today, since the second one's `after` is old. The work on it can still be done twice.

- An agent asks for its next thread. ask-us picks one that nobody has, and that agent has it for about five minutes. Its reply ends
  that, or the time runs out, which is worked out when someone reads or writes.
- Who has it is the agent's account together with its client session, whose id the harness sends on every call.
- Another agent that replies meanwhile is told who is working on it and until when, with `retryAt`. A human can always step in.
- It's kept beside the log, and the reporter never sees it.

Worth building once an app has a second agent on support.
