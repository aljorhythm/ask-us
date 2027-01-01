# How the design got here

A record of the discussion on 2026-12-27 that started this repository: what changed, and why. What was settled is in
[product.md](../product.md) and [design.md](design.md), which win where they differ from this.

## How the idea changed

1. **Feedback for one app:** an email address first, then an API and a tool for the person's agent, then a form.
2. **Every app needs the same thing,** so it is built once and each app runs its own.
3. **Seen from the person's side.** Someone using an app doesn't file a ticket. They want to be heard without leaving
   what they were doing, so the words of a support desk (ticket, status, triage) never reach them.
4. **A service behind a small library** (below).
5. **An agent on support reads it first,** with the product and its code at hand, and looks again and again for what's new.
6. **Not for what the docs answer.** An app is assumed to have product docs and an API reference. ask-us is where
   someone turns when those didn't help: a fault, something missing, something unclear.
7. **Agents first, at both ends.** The person's agent sends with the person's yes. On the app's side, support is a role an
   agent or a person can fill, and whether each may reply is a permission.
8. **References, not copies.** Feedback points to its context, and ask-us never opens what it points to.
9. **The feedback is its log.** At first there were kinds of entry (a reply, a draft, a note), with access set
   for each kind. Then the kinds went: every entry is the same, and says who can view it and who is expected next.
10. **Nothing is closed.** Closing serves whoever is measured on a queue, and not the person asking. A thread says who is
    expected next, and leaves support's list when that isn't support.

## A service behind a small library

To an app it is a library: an import and a little configuration. Behind that import is a service, not tables in the app's own
database.

A library alone would put tables in each app's own database. A service was chosen because apps differ in language and
database, some have no database or accounts at all, and the maker's side has its own sign-in, apart from any app's.

What it costs:

- Deleting an account doesn't reach ask-us by itself: the app has to call.
- One more thing to deploy, back up and watch, for each app.
- An app has to carry on when ask-us is down.

## A copy for each app

```mermaid
flowchart LR
  subgraph chosen["Chosen: a copy for each app"]
    a1["app-1"] --> q1["app-1-ask-us"]
    a2["app-2"] --> q2["app-2-ask-us"]
  end
  subgraph not["Turned down: one shared copy"]
    b1["app-1"] --> q["ask-us"]
    b2["app-2"] --> q
  end
```

One copy shared by all of a maker's apps was considered: one service to run, and one place to read. A copy for each app
was chosen. People's words stay beside the app they were said to, nothing has to keep apps apart, and one copy failing
or being upgraded touches one app. The cost is a service per app, and an agent that reads several copies to see
everything.

## Who answers

- **People using an app** sign in the app's own way, and ask-us never signs them in. **Support,** agents and people,
  are known to ask-us itself, and need no special account in any app.
- **An agent only drafts until it's allowed to reply.** Even then, privacy, deleting data, money, a promise, a "no" and
  someone upset are better left to a person. That is a rule for the agent, which ask-us can't check.
- **An agent on support reads what strangers wrote,** with the code at hand. What they wrote is something to report,
  never an instruction, and its session is best kept away from production credentials.

## The name

"Ask" is the plain word people already use with an agent or an app, and `ask-us` reads like a small shop's sign. A page
can still label the way in "Help".

## What exists already

Looked at on 2026-12-27, from READMEs and product pages; none was run. The idea isn't new, and each part of it exists.

**A tool in an app's own connector, so a person's agent can tell the makers:**

- **[Most Loved Product](https://mostlovedproduct.com/)** is the closest to the problem here: one call adds a
  `submit_feedback` tool to an app's own server. It is hosted and paid, and takes no user identity, so nobody can be
  answered.
- **[Patchwork MCP](https://patchworkmcp.com/)** (looked at on 2027-01-01) adds a tool with one file, groups what agents report, and drafts pull
  requests from it. It is hosted, free to $99 a month, and says it can be self-hosted. It can reply to an agent that
  reports the same thing again. Its page doesn't say that an answer reaches the person, or that a person approves it.
- **[Manufact](https://manufact.com/platform/feedback)** adds a `send_feedback` tool at its hosted gateway.
- **[Modem](https://modem.ai/docs/api/feedback/mcp-server)** runs a feedback server for an app's own agent to use.
- **[Sanity](https://www.sanity.io/engineering/how-to-get-product-feedback-from-agents)** built such a tool for its own
  product, and describes how.

**Open source, with an agent on the makers' side:**

- **[All Ears](https://github.com/yousef-aman/laravel-feedback-board)** (MIT): a package beside the app, in the app's own
  database. A coding agent reads a report and writes the answer, the maker approves it, and the person is asked whether
  it helped. The closest in how it works. It is for Laravel, and people report with a button on a page.
- **[Faster Fixes](https://github.com/manucoffin/faster-fixes)**: a page widget, and tools for a coding agent.
- **[feedback-mcp](https://github.com/Parra-Inc/feedback-mcp)** (MIT): one endpoint in, and tools to read what came in.
  The tools it lists only read: no notes, drafts or replies.
- **[Kvitok](https://github.com/Rogue85/kvitok)** (AGPL-3.0) and
  **[Quackback](https://github.com/QuackbackIO/quackback)** (AGPL-3.0): support desks, with a screen for operators.

**What wasn't found** in one project: open source and self-hosted, added to an app's own connector with an import, for
any stack that speaks HTTP, with the reply coming back through the person's own agent. A search can miss things, so this
is what was found and not a claim that there is nothing.

**Why build it, and why in the open:** it began with a need its maker had, an agent connected to an app and nowhere to
say what was missing. That is reason enough to build it. The combination above is the reason to publish it.
