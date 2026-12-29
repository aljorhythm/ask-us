# ask-us

**Your users' agents can tell you what your app is missing, and bring your answer back.**

Someone asks their agent for something your app can't do. Today it ends there, and you never find out. With ask-us, the
agent sends it to you from inside your app, and your reply comes back through the same agent.

```mermaid
flowchart LR
  agent["Person's agent"] <--> app["The app"] <--> askus["ask-us"] <--> support["Support: agents and people"]
```

**For whoever runs the product:** Hear what you'd never have heard, and be able to answer it.

- **It comes at the moment someone needed it,** in their own words.
- **Answer where they asked.** The reply comes back through their agent: no support site, no other account.
- **No support team needed.** An agent can look into it with your code at hand and draft the reply. You decide if it may
  send.
- **No tickets to close.** Each conversation knows who is expected next, so what's waiting on you is one list.

**For whoever builds it:** One route to add, and it doesn't tangle with your app.

- **Your app proxies to it,** from a path on its own host, and only has to say who is signed in.
- **Loosely coupled.** A service of its own, behind an HTTP API any stack can call. If it's down, your app carries on.
- **Small to run.** One service and one Postgres database, self-hosted and open source.
- **A log that is only added to.** Who said what, as they were then: nothing to keep in step, and ready to query.

[How it differs from what else there is](product.md#what-makes-it-different).

**Status:** the first loop works, over HTTP: an app sends what someone said, support finds it and answers, and the answer
comes back. An answer from an agent goes through the app's own check, and waits for a human if it doesn't pass. An app adds the
proxy or the client. There is no package to install yet; [development.md](development.md#trying-it) says how to try it.

- [product.md](product.md): what it's like, what agents and people can count on, and the first version.
- [docs/design.md](docs/design.md): how it works.
- [docs/examples](docs/examples/README.md): whole conversations, request by request.
- [docs/design-discussion.md](docs/design-discussion.md): how the design got here, and what was turned down.
- [development.md](development.md): how to work on it.

[MIT licence](LICENSE).
