---
status: next
---

# Two sessions of an agent never work on the same thread at once

Two replies can't both go out today, since the second one's `after` is old. The work on it can still be done twice, and when several
sessions share one agent's key, ask-us can't tell them apart.

**A soft session id.** An agent on support sends `Ask-Us-Session: <id>` with each call: whatever its harness calls the session it runs in, such as
`CLAUDE_CODE_SESSION_ID`.

- **It says which one, and never who.** The key says who: what an agent may do, what it's tagged as and what waits on it stay the
  agent's, so nothing waits on a session that has ended.
- **Soft:** ask-us takes the agent's word for it. A wrong one can only cause the work to be done twice, which is how it is today. It never
  decides what someone may read or write.
- **Parsed all the same:** 1 to 100 letters, digits, `-`, `_`, `.` and `:`. Taking a thread without one is refused, and nothing is made up in its place.

**Taking a thread.**

- An agent asks for its next thread. ask-us picks one that nobody has, and that session has it for five minutes. Each call it makes about
  the thread starts the five minutes again. Its reply ends that, or the time runs out, which is worked out when someone reads or writes.
- Asking again from the same session gives the same thread, so a retry is safe.
- Another session that replies meanwhile is told that someone is working on it and until when, with `retryAt`. A human can always step in.
- It's kept beside the log, and the reporter never sees it. Support sees which session has it, and which one wrote an entry, to find it again.

**Not a key for each session.** That would prove which session it was, and let one be cut off alone. It needs keys to be made, handed over and
ended for every session, and preventing double work doesn't need proof. If one session ever has to be stopped without the others, that is when.

**Until then,** sessions of one agent have to share its key from a secret store: `PUT /agents/helper` again makes a new one, and the others'
stop working.
