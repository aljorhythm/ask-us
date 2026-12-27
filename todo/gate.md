---
status: next
---

# The gate: check, hold and release

[The gate](../docs/design.md#the-gate), as designed:

- `check` from the configuration, run without locking the thread.
- Every answer from an agent held while an earlier one waits for a human.
- `release`, by a human who may answer, and the reporter seeing what was released at the time it was.

Until it's in, every answer from an agent is held, and a human has to write their own.
