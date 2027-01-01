# ask-us

**Your users' agents can tell you what your app is missing, and bring your answer back. An agent of yours
can answer, and you decide which answers a person must approve first.**

Someone asks their agent for something your app can't do. Today it ends there, and you never find out. With ask-us, the
agent sends it to you from inside your app, and your reply comes back through the same agent.

```mermaid
flowchart LR
  agent["Person's agent"] <--> app["The app"] <--> askus["ask-us"] <--> support["Support: agents and people"]
```

## An agent answers, a person approves

```mermaid
flowchart LR
  agent["An agent writes an answer"] --> check{"Your app's check"}
  check -->|passed| out["They get it"]
  check -->|"a date, a refund, a no, or not sure"| person{"A person"}
  person -->|approves| out
  person -->|"writes their own"| out
  person -->|"sends it back"| agent
```

- **You decide what needs a person.** The check is a function of yours: plain rules, another agent, or both.
- **When in doubt, a person looks.** With no check, or one that fails or takes too long, every answer from an agent waits.
- **An agent can't talk its way past it.** Once one answer waits, so does every other answer from an agent in that conversation, until a
  human steps in.
- **It's all in the log:** what was written, why it needed approval, who approved it and when.

[A whole conversation where this happens](docs/examples/2-approved.md), and [how it works](docs/design.md#approval).

## Why have it

**For whoever runs the product:** Hear what you'd never have heard, and be able to answer it.

- **It comes at the moment someone needed it,** in their own words.
- **Answer where they asked.** The reply comes back through their agent: no support site, no other account.
- **Answer from Claude, or any agent of yours.** It reads you what came in, and sends or approves an answer when you say so.
- **No support team needed.** An agent can look into it with your code at hand and write the answer. You step in where it matters.
- **No tickets to close.** Each conversation knows who it's waiting on, so what's waiting on you is one list.

**For whoever builds it:** A few lines to add, and it doesn't tangle with your app.

- **Through what your app already has:** its MCP server, its API, or both. Your app only has to say who is signed in.
- **Ready for agents.** One line adds two tools to the MCP server you have, or one route gives you a server with only those.
- **Nothing more to run.** On Node it lives in your app's server, on your app's Postgres, in a schema of its own. For any other stack
  it's a service with an HTTP API.
- **Loosely coupled.** If it's down, your app carries on. Self-hosted and open source.
- **A log that is only added to.** Who said what, as they were then: nothing to keep in step, and ready to query.

[How it differs from what else there is](product.md#what-makes-it-different).

**Status:** the first loop works, over HTTP: an app sends what someone said, support finds it and answers, and the answer
comes back. An answer from an agent goes through the app's own check, and needs a human's approval if it doesn't pass. An app runs it
inside its own server or beside it, and adds the proxy, the client or the two tools for agents. It isn't on npm
yet; [Adding it to an app](docs/adding-it.md) is all you write, and says how to install it before then.

**Our own copy is live:** https://web-production-577a64f3.up.railway.app, where ask-us hears about ask-us. Its tools read these docs to your agent, and tell us
what's missing. For now only its makers can sign in, with GitHub:

```bash
claude mcp add --transport http ask-us https://web-production-577a64f3.up.railway.app/mcp
```

- [docs/adding-it.md](docs/adding-it.md): adding it to an app.
- [product.md](product.md): what it's like, what agents and people can count on, and the first version.
- [docs/design.md](docs/design.md): how it works.
- [docs/examples](docs/examples/README.md): whole conversations, request by request.
- [docs/design-discussion.md](docs/design-discussion.md): how the design got here, and what was turned down.
- [docs/release-plan.md](docs/release-plan.md): how it gets published, and why it's free.
- [development.md](development.md): how to work on it.
- [SECURITY.md](SECURITY.md): reporting a security problem, in private.

[MIT licence](LICENSE).
