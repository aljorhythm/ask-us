# What changed in each version

For whoever has `ask-us` installed, the newest first. Before `1.0.0` a version may break something, and then it says so here first.

## 0.1.2

Nothing breaks: code written for `0.1.1` works as it is.

- **A page for support, `ask-us/page`:** what waits for you, each thread, answering and approving, in a browser. Your app serves it at an address you
  choose, behind your own sign-in: [adding it](docs/adding-it.md#3-answer-from-your-own-agent). Without it nothing changes.
- **`supportTools` takes `page`,** a function of yours that gives that page's address, and then each answer of `support_inbox` ends with it.
- **`support_inbox` says which of the two a thread needs:** an answer, or your approval of an agent's.

## 0.1.1

**This breaks code written for `0.1.0`:** every message needs an `id`, a new UUID that whoever writes it makes up before sending it. Sent twice with the same
one, it's kept once.

- **Your own code:** give `send()` an `id`, such as `crypto.randomUUID()`. In a form, make it when the form opens, and not when its button is pressed.
  `0.1.0` takes one too, so you can do that before you upgrade.
- **The tools** `tell_the_makers`, `support_note`, `support_answer` and `support_approve` ask the agent for one. There is nothing for you to do.

## 0.1.0

The first one, on 2027-01-01. People using your app tell you what's missing through their own agent, your support answers, a human approves what
needs it, and the answer comes back.
