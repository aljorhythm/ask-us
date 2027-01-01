# Examples

Whole conversations, request by request. Read 1 to 3 for the idea, 6 for who a thread waits on, and 7 and 8 for what
an error says.

1. [Mina asks, and gets an answer](1-ask-and-answer.md)
2. [An answer needs approval, and a human approves it](2-approved.md)
3. [An answer needs approval, and a human writes their own](3-replaced.md)
4. [Support talks it over](4-between-support.md)
5. [A thank you that needs no reply](5-thanks.md)
6. [Tagging who should act](6-tagging.md)
7. [What goes wrong on Mina's side](7-minas-mistakes.md)
8. [What goes wrong on support's side](8-supports-mistakes.md)
9. [What each side is told first](9-the-guides.md)
10. [Two sessions of one agent](10-two-sessions.md)

**Who's who:** Mina and Dana use the app, through their own agents. On support, helper is an agent and Sam a human, and both may
answer. In this app an agent's answer that names Friday needs approval.

**How to read one:**

- The first line of a block is who asks, and what. The lines under it are the body, and then comes the answer.
- Everything in it was really sent and answered. Only the writing is shorter: bodies are JSON, ids are UUIDs (`e1` is an entry,
  `t1` a thread), times are full dates, and `helper (agent support)` is an object with a type, a name and an identity.
- **Waiting on** is who has to act once that is kept.

**They can't go out of date.** `test/examples.test.ts` has the conversations, and fails when an answer changes. `ask-us-examples`
writes them again, and the diff shows what changed. To add one, write it there.
