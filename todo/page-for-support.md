---
status: next
---

# A human on support gets a page too, and its address

An app that adds ask-us gives its makers four tools for their agent, and nothing to open in a browser. Someone who did it for real, on 2027-01-02,
looked for an address first, and then wasn't sure whether they had to approve or to answer. "A human support should be provided a url for the UI as well."

[ask-us's own app](../docs/deploy.md) has such a page at `/app`: what waits, each thread, answering and approving. It's in this repo's
[app](../app/web.ts) and [web](../web), not in the package, so nobody else gets it.

**One page for a thread, and everything happens there:** reading it, answering, and approving an agent's answer, which sits in the log with its
button. Not a page for approvals beside it. "This should be just in the thread page."

**Done when:**

- The package has the page, and an app serves it with a line or two at an address it chooses, behind its own sign-in, for the same human it gives
  `supportTools`.
- `support_inbox` gives each thread's address, so that an agent can hand it over. An app that serves no page gets no address.
- The list, the thread's page and the tool say which of the two a thread waits for: an answer of yours, or your approval of an agent's.
- [Adding it](../docs/adding-it.md) says how, and ask-us's own app uses the same.

**To keep:** the tools stay enough by themselves, and the page is optional. React and its build stay out of what an app installs: the package has the built files.
