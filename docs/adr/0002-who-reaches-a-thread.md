# 2. Who on support reaches a thread

Date: 2027-01-02

## Status

Proposed

## Context

Everyone on support can read every thread. That's fine for one owner and an agent. It isn't once other humans help: each would read what everyone
said, and not only what they're asked about.

## Options

| | Option | For | Against |
| --- | --- | --- | --- |
| A | **Whoever it ever waited on, by name.** A few reach all | Nothing new to keep or to manage: the log has it, and tagging is how threads are handed on already | Nobody can be taken out of one thread. To let someone in is to ask them to act |
| B | A list of members on each thread | Exact: anyone in or out at any time | A second list to keep true beside the log, with calls to change it, and who may |
| C | By group or role, such as billing | Good for a big team | Groups to set up, and someone to sort each thread. Nobody has asked for it |
| D | Only whoever it waits on now | The strictest | Whoever answered loses the thread as they answer, and can't look back at what they said |

A by itself has a gap: a new message waits on `support`, which is everyone. So only a name counts, and somebody has to reach all, to find what
is new.

## Decision

A, with one setting for each one on support: `reaches`, `all` or `tagged`. A human starts with `tagged`, and an agent with `all`.
[The design](../design.md#who-can-reach-a-thread) has the rules.

## Consequences

- Threads change in nothing, and those there are today work as they are.
- Tagging someone shows them the whole thread, so it's a little more than asking.
- An agent that reaches all is trusted with everything.
- B can be added later, on top: a list that lets in, or keeps out, whoever the log doesn't.
