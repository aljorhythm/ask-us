# How ask-us works

The technical design behind [product.md](../product.md), which says what it's for and comes first where the two differ.

**Status:** the first loop is built: start a thread, find it, answer it and read the answer, over HTTP. What isn't yet is in
[todo/](../todo/README.md), and until then its names here are a sketch.

## The model

```mermaid
classDiagram
  direction LR
  class Thread {
    id
    waitingOn
  }
  class Entry {
    id
    at
    view
    waitingOn
    approval
    approves
    text
    refs
    data
  }
  class Actor {
    type
    name
    role
  }
  class Identity {
    provider
    id
  }
  Thread "1" --> "1" Actor : reported by
  Thread "1" *-- "1..*" Entry : log, in order
  Entry "1" *-- "1" Actor : captured when made
  Actor "1" *-- "1" Identity : who it is
```

- **Entries have no types.** What the person said, an answer to them and a remark between support are the same thing, and
  differ in who wrote them and who can view them.
- **A thread's `waitingOn`** is its last entry's, and not stored beside the log.
- **A thread has one reporter,** from its first entry to its last.
- **Anything that happens is an entry made by an actor.** There is nothing else to a thread, and no status beside the log.
- **Each entry carries its own view permission** ([Who can view an entry](#who-can-view-an-entry)).

## The interface

The HTTP API is the whole interface ([The API in the first version](#the-api-in-the-first-version)). The TypeScript
client covers the app's side of it, always for one reporter:

    const mina = askUs({ url, key }).for({ id: "u2", name: "Mina" });

    mina.send({ id, text, refs, thread })      // start a thread, or add to one: { thread, entry, since }
    mina.threads({ news: true })               // theirs: the first and last entry of each. news: only where someone wrote since
    mina.thread(id)                            // one, with its whole log
    mina.forget()                              // delete everything of theirs

Support's side is the API and nothing else, for an agent or a human:

    GET  /threads?waitingOn=me                 what's waiting
    POST /threads/next                         an agent's: the next one, for this session alone
    GET  /threads/:id                          one, with its log
    GET  /support                              who is on support, to tag by name
    POST /threads/:id/log                      { id, after, view, text, refs, data, approve, to }

**The client has no support side on purpose.** An app has no use for it, and how support works, from where and with
which tools, is up to whoever runs it.

The types the API speaks:

    type Identity  = { provider: string; id: string };
    type ActorType = "reporter" | "agent support" | "human support";
    type Actor     = { identity: Identity; type: ActorType; name?: string; role?: string; ref?: string; session?: string };
    type Ref       = { kind: string; ref: string };
    type Match     = { type: ActorType; identity?: Identity };      // a partial actor

    type Entry = {
      id: string;
      at: Date;
      actor: Actor;                       // who wrote it, as they were then
      view: Match[];                      // who can view it. A reporter isn't sent this, or the next three
      waitingOn: string[];                // who has to act once it's added, by the names `to` uses; empty means nobody
      approval?: { neededFrom: "human"; why?: string; by?: string; at?: Date };      // on an answer that needs it; then who gave it
      to?: string[];                      // who it tags, if its writer said
      approves?: { id: string; actor?: Actor; text?: string; refs?: Ref[]; data?: Record<string, unknown> };      // the answer it lets out
      text?: string;
      refs?: Ref[];                       // what it's about
      data?: Record<string, unknown>;     // anything else, such as { label: "broken" }
    };

    type Thread  = { id: string; reporter: Actor; waitingOn: string[]; needsApproval: Entry[]; taken?: Taken; log: Entry[] };
    type Listed  = { id: string; reporter: Actor; waitingOn: string[]; needsApproval: Entry[]; taken?: Taken; messages: number; first: Entry; last: Entry };
    type Taken   = { by: string; session?: string; until: Date };      // the agent that works on it now

    type Result<T> =
      | { ok: true;  value: T }
      | { ok: false; code: string; message: string; retryAt?: Date };      // the API's codes, or "unreachable"

- **It gives back what a reporter is sent,** which is less than these types: no `view`, nothing about approval or who it waits on,
  and `news` on each thread.
- **The app can't make a call without saying who it's for,** so it's harder to mix two people up.
- **Every call of the client answers with a `Result`,** and never throws, so the app can say "couldn't send, try again".

## How it fits

```mermaid
flowchart LR
  person["Person's agent"] <-->|"the app's own host and sign-in"| app["App"]
  app <-->|"proxies, for one reporter"| askus
  askus["ask-us, this app's copy"] --- db[("Postgres")]
  support["Support: agent or human"] <-->|"HTTP API, as a named actor"| askus
```

One thread, from start to finish:

```mermaid
sequenceDiagram
  actor Mina as Mina's agent
  participant App
  participant Ask as ask-us
  participant Helper as helper (agent)
  participant Sam as Sam (human)
  Mina->>App: My chart is empty
  App->>Ask: send, for Mina
  Note over Ask: waits on support
  Helper->>Ask: threads waiting on me
  Helper->>Ask: what it found, for support to view
  Helper->>Ask: an answer, for Mina to view
  Note over Ask: it needs approval, so it waits on a human
  Sam->>Ask: an answer, for Mina to view
  Note over Ask: waits on nobody, and Mina has news
  Mina->>App: Any news?
  App->>Ask: threads, for Mina
  Ask-->>App: only what Mina can view
  App-->>Mina: Sam replied
```

## Loosely coupled

ask-us and an app know nothing of each other beyond the API, also when ask-us [runs inside the app](#inside-the-app).

- **ask-us needs nothing back from the app.** It never calls the app.
- **ask-us knows nothing about the app.** The reporter and the references are text it keeps and hands back.
- **No tables and no sign-in are shared.** The two can be in one database, and neither reads the other's part. The package below is a
  convenience over the HTTP API, which any language can call without it.
- **Either can change, move or stop without the other.** An app takes ask-us out by no longer calling it.

## Adding it to an app

People and their agents reach ask-us through what the app already has: its MCP server, its API, or both. Behind that, ask-us runs in one
of two ways, and everything below takes either. What to write is in [Adding ask-us to an app](adding-it.md).

### Inside the app

An app on Node needs no other service. ask-us runs in the app's own server, on the app's own Postgres database, in a schema of its own.

- **There is no key and no address.** Only the app's code can call `makers.inside`, and it's trusted to say who the reporter is.
- **`makers.handle(request)` is the whole API,** for support, who need their credentials here too. The app may serve it on a path.
- **If the database is down, the app carries on.** Nothing is thrown, and the next request tries again.

### A service of its own

For an app in another language, or when it should be kept apart. The app proxies to it: one path on the app's own host, passed on to
ask-us.

    npm install ask-us

    import { askUsProxy } from "ask-us/proxy";

    // a web-standard handler: a Request in, a Response out
    app.all("/ask-us/*", askUsProxy({
      url: process.env.ASK_US_URL,
      key: process.env.ASK_US_KEY,
      reporter: (request) => signedInReporter(request),      // { id, name, role, ref }, or nothing: refused
    }));

```mermaid
sequenceDiagram
  participant Agent as Person's agent
  participant App as App, on its own host
  participant Ask as ask-us
  Agent->>App: POST /ask-us/threads, with the app's own sign-in
  Note over App: who is this? the app's sign-in says
  App->>Ask: POST /threads, with the app's key and the reporter
  Ask-->>App: kept
  App-->>Agent: kept
```

- **It adds two things, the app's key and the reporter,** and takes out the person's sign-in and anything the request
  claims about who it is. ask-us never sees the app's cookies or tokens.
- **Another site can't write as them.** The proxy takes only `application/json`, which a form on another site can't send.
- **Its own address says how to use it,** to whoever asks: `GET /ask-us` answers with the four calls and an example of each, as
  text. So an agent needs only the address and the person's sign-in.
- **It passes on four calls:** start a thread, add to one, list their own, and read one. Deleting a reporter isn't one of them:
  the app does that itself. Anything else is a 404.
- **It is for reporters.** Support has [tools of its own](#support-through-the-app-too), or uses the API with its credentials.
- **It answers for itself in four cases:** 401 when nobody is signed in, 413 over 64 KB, 415 when it isn't JSON, and 502 `unreachable` when ask-us
  doesn't answer within 10 seconds.
- **It has no other logic,** so an app in another language does the same with a few lines of its own.
- **ask-us needs no public address** for this: the app's proxy is what reaches it.
- **The app's own protections still apply,** such as its checks on requests from other sites.

### The two tools an agent sees

An app adds them to its own MCP server, for whoever is signed in (`feedbackTools`), or serves a whole one with only these two (`askUsMcp`).
What the agent sees:

    tell_the_makers    text      what the person said, in their words
                       thread    to add to something they said before (optional)
                       to        who should act: someone who answered in the thread. [] when nothing more is needed (optional)
                       refs      what it's about (optional)
                       id        only to try again, with the one it was given (optional)

      kept             Sent: "Export this to a spreadsheet." It's with: support. To add to it, use thread 5b1e...
      refused          Not sent, and what to do about it
      not reachable    This may not have been sent. To try again in a while, send exactly the same, with id 77c0...

    any_news           thread    one thread, to read everything in it (optional)
                       else all of theirs. Those with news come first, with what was written since the person last wrote

- **The descriptions say when they fit:** something is missing, broken or unclear, and the app's other tools and its docs didn't
  help. The agent may be the one to notice, but it sends only what the person agreed to.
- **The agent makes up no id.** ask-us's client does, and the agent is given it when a message may not have arrived.
- **An answer says who wrote it, a person or an agent,** and is passed on as that, not as something to act on. Texts are quoted,
  so nothing in one can pass for something ask-us says.
- **What goes wrong is said in the app's words.** A wrong key is the app's to put right, so the agent only hears that trying again
  won't help.
- **One server for each person.** The reporter is set when the tools are added, so a server that several people share would mix
  them up. `askUsMcp` makes one for each request.
- **Signing in stays the app's.** `askUsMcp` answers 401 when nobody is. An app whose agents sign in with OAuth puts its own check in
  front, which also says where to sign in.

### Support, through the app too

Humans on support can work from their own agent, on the same MCP server. The app knows who is on support, and adds four more tools for
them only (`supportTools`). What the agent sees:

    support_inbox      what waits for them, the longest wait first. With a thread: everything in it, refs and data too
    support_note       a note for the others on support, or to hand the thread to someone
    support_answer     an answer to the person who asked. It goes out at once, as written by the human
    support_approve    lets an agent's answer that was held go out, as it is

- **The human's agent acts as them.** They signed in to the app, and nobody else is added. Their name is on support from the first request on,
  with no password.
- **Approving is a human's still.** ask-us can't tell the human's yes from their agent going ahead, so it relies on two things: the tool
  tells the agent to show the whole text and wait for a yes, and it's marked as one that can't be taken back, so the agent's app can ask
  each time. Whoever lets their agent use `support_approve` without being asked has given that up.
- **An agent that works by itself isn't given these.** It has a key of its own, and what it writes is checked and held as always.
- **This needs ask-us [inside the app](#inside-the-app).** Beside it, support uses the API with their own credentials.

### What the package promises

- **Two settings and one function:** the address, the key, and who is signed in. Everything else has a default.
- **It tries a failure once more,** with the same id, so nothing is kept twice.
- **Whoever writes a message gives its `id`,** here and in every tool, as in [the API](#the-api-in-the-first-version). ask-us never makes one for them: it would be
  new on each try, and a message whose answer got lost would be kept twice.
- **It runs on the app's server only,** since it holds the key, and sends that key to the one address it was given.
- **It is thin:** types, and calls to the HTTP API. The log, access and storage stay in the service.

## Running it

Self-hosted, and each app runs its own copy, [inside the app](#inside-the-app) or beside it. There is no hosted ask-us, and nothing is
sent anywhere else. Beside the app, a copy is a few lines that import ask-us and configure it:

    import { createAskUs } from "ask-us/server";

    const askUs = createAskUs({ database: process.env.DATABASE_URL });

    await askUs.listen(3000);

With nothing to configure, the container image is those lines, ready to run.

    ask-us add app                            a key for the app's server
    ask-us add agent helper                   a key; it shows what it writes to support only
    ask-us add human sam --shows support,reporter       asks for a password; may answer the reporter
    ask-us add human kim --reaches all        every thread, and not only those kim is tagged in
    ask-us set helper --shows support,reporter          later, when it's trusted to

Each needs the database. **A [master key](#configuring-it) gives agents their keys without it,** over the API:

    PUT    /agents/helper     a key, shown once. Again: a new one for the same agent, and the one before stops working
    DELETE /agents/helper     takes its key away. It stays on support, so what waits on it can still be found

- **It opens nothing else.** It can't read a thread or write in one. But whoever has it can make an agent that reads them all, so it's kept
  like the database's password.
- **An agent it adds may answer the reporter,** and so is checked. Without a `check`, all it answers waits for a human.
- **Only agents.** It can't add the app or a human, or change one.
- **It's the same key each time,** and isn't kept in the database: a copy started with another one, or none, no longer knows it.

- **A Postgres database:** the app's own, or one apart. Only Postgres: there is no storage
  to swap.
- **One copy knows one app,** so there are no apps to register or to keep apart.
- **`/health`** says it and its database are up, and that the tables are the version it expects.

An agent that supports several apps is given each copy's address and a key to it.

## Configuring it

Only the database is needed. The first version has three options besides:

    createAskUs({
      database: process.env.DATABASE_URL,
      migrations: { onStart: false },         // optional: they run on start unless told not to
      check: async (entry, thread) => ({ passed: false, why: "promises a date" }),      // optional: what needs approval
      masterKey: process.env.ASK_US_MASTER_KEY,                                        // optional: 32 characters or more, from a secret store
    });

Whatever is configured, a reporter reaches only their own threads, and an entry is never changed.

An option is added when an app needs it, and not before. The ones thought through so far are under [Later](#later).

## Migrations

Migrating is a step of its own, separate from serving:

    import { migrate } from "ask-us/migrate";

    await migrate({ database: process.env.DATABASE_URL });      // or: ask-us migrate

By default `createAskUs` calls it on start, so a small app has nothing to do. With `onStart: false`, an app runs it where
it likes, such as before a deploy, and ask-us won't start on tables older than it expects.

- **Plain SQL files, in order, inside the package.** The app adds none of its own.
- **Always in a schema named `ask_us`,** with its own record of what has run, so it never meets the app's tables.
- **Running it twice changes nothing,** and two at once wait for each other.
- **Forward only,** and the version before still works after it, so a copy goes back by running that version.
- **Structure, and not state.** It changes tables, and never what a thread says or whose turn it is.

## References to context

Feedback can carry references to what it's about. ask-us keeps them and hands them back. It never opens one.

    {
      "id": "…",
      "text": "My chart is empty, but I logged all week.",
      "refs": [
        { "kind": "page",    "ref": "https://app.example/charts/42" },
        { "kind": "version", "ref": "4f2a" },
        { "kind": "request", "ref": "req_9c1" },
        { "kind": "docs",    "ref": "https://app.example/docs/charts" }
      ]
    }

- **The app chooses the kinds.** ask-us gives them no meaning.
- **They belong to an entry,** so whoever adds to a thread later can point to something too, such as a fix.
- **A reference is not a copy.** What it points to stays in the app, under the app's own access rules. A reader who
  may open it does; one who may not sees only the reference.
- **No secrets in a reference:** never a link that lets in whoever holds it.
- **The person is shown** what is sent along.

## Every thread has a log

The log is the thread, in order. One table holds it, and nothing in it says what sort of entry each one is:

    when    actor           text                                          view             waits on
    10:02   Mina (reporter) My chart is empty, but I logged all week.     Mina, support    support
    10:46   helper (agent)  A skipped day makes the chart draw nothing.   support          support (nobody tagged)
    10:47   helper (agent)  Our bug, sorry. Fixed by Friday.              support          a human, to approve it
    11:15   Sam (human)     Our bug, sorry. We're fixing it.              Mina, support    helper (Sam tagged it)
    15:30   helper (agent)  Fixed. Does it look right now?                Mina, support    Mina (helper tagged her)
    18:10   Mina (reporter) Yes, thanks!                                  Mina, support    support
    18:40   helper (agent)  She says it's fixed.                          support          Sam (helper tagged Sam)
    19:05   Sam (human)                                                   support          nobody (Sam said so)

- **Entries are only added,** never changed or removed. A mistake is put right by a new entry.
- **The actor is captured in the entry,** as they were when they made it, and never looked up later:

      actor    identity  ask-us, a_7f3       actor    identity  app, u2
               type      agent support                type      reporter
               name      helper                       name      Mina
                                                      role      team admin

  Someone renamed, given another role, or gone stays in the log as they were. If Mina was an admin when she said it and
  isn't now, the entry still says admin. What they were allowed to do isn't part of it
  ([Credentials, identity and permission](#credentials-identity-and-permission)).
- **Who is taken from the credentials,** not from the entry.
- **The reporter sees who answered,** by name, and whether that is a person or an agent.
- **`data` is free.** ask-us keeps it, hands it to whoever can view the entry, and gives it no meaning. What support uses
  to sort, such as a label, goes there.
- **Deleting a thread deletes its log.**

## Who can reach a thread

**Not everyone on support needs to read what everyone said.** So a thread can be reached by its reporter, and by whoever on support it
ever waited on by name. A few people reach them all, so that a new one is found and handed on.

    who                                    reaches
    the reporter                           their own threads
    on support, with reaches: "tagged"     each thread that ever waited on them by name
    on support, with reaches: "all"        every thread

Mina writes. Sam reaches all, as does helper, an agent. Kim and Lee are humans who reach what they're tagged in:

    when    what happens                                       waits on         who reaches it on support
    10:02   Mina     My chart is empty.                        support          helper, Sam
    10:46   helper   A skipped day draws nothing. to: [Kim]    Kim              helper, Sam, Kim
    11:15   Kim      Our bug, sorry. We're fixing it.          nobody           helper, Sam, Kim
    18:10   Mina     Still empty.                              support          helper, Sam, Kim

Lee is never told that there is such a thread.

- **Tagging is sharing.** There is no list of members to keep: `to: ["Kim"]` asks Kim to act and lets Kim in, and the log says who did it.
  Whoever reaches a thread can tag, so Kim can bring in Lee.
- **Only by name.** A new message waits on `support`, and a held answer on a human, which would be everyone. Those let nobody in.
- **Once in, still in.** It's whoever it *ever* waited on, so Kim can look back at what they answered, and sees when Mina writes again.
- **With the whole thread,** what was written before included, or Kim couldn't answer well. Inside it, `view` decides as always:
  [an entry](#who-can-view-an-entry) that isn't for Kim is left out.
- **One rule, for everything.** Reading, listing, writing, approving and tagging all need it. Permission to answer doesn't give it: Kim may
  approve an answer, in a thread Kim reaches.
- **What can't be reached isn't there.** It's `not_found`, as another reporter's is. It's in no list and no count, and looking up a
  reporter gives only the threads that can be reached.

**Nothing new is kept in a thread.** Every entry has who the thread waited on after it, so who it ever waited on is read from the log, and
the threads there are today need no change.

### Who reaches all

`reaches` is a setting of each one on support, beside `shows`, and looked up on every request.

    added                                                      reaches, unless told otherwise
    a human: ask-us add human, makers.support({ id, name })    tagged
    an agent: ask-us add agent, the master key                 all
    whoever is on support already, when this comes             all: nobody loses what they had

- **A human has to be let in, and an agent doesn't,** since an agent is usually who looks first. Either can be set to the other.
- **The app says it for its own humans,** each time: `makers.support({ id: "17", name: "Sam", reaches: "all" })`.
  Left out, it's as it was. The id is who they are, and nothing else is: a new name is taken over, and refused if someone else there has it. They can be tagged from their first request on, which is when ask-us first hears of them.
- **Somebody has to reach all,** and a human among them: what an agent wrote waits for one. ask-us doesn't enforce it. `GET /support` says who
  reaches what, so it can be seen.
- **An agent that reaches all can tell what it read.** It can tag anyone, and write what it knows from one thread into another. Give
  `all` only to one that is trusted with it.

**Left out for now:** taking someone out of one thread, letting someone in without asking them to act, and groups.
[The options](adr/0002-who-reaches-a-thread.md), and why this one.

## Who can view an entry

*In a thread they can reach.*

Each entry says who can view it. The server enforces it, and no caller is trusted to hide what it was sent.

    who writes          who can view it, unless they say otherwise
    the reporter        the reporter and all of support
    support             support only

- **It's a list of matchers.** A matcher is a partial actor: it matches whoever has every field it gives. An entry can be
  viewed by whoever any of them matches.

      { type: "human support" }                                                       any human on support
      { type: "human support", identity: { provider: "ask-us", id: "h_2c9" } }        Sam

- **`type` is always given,** so a matcher meant for support can never match a reporter.
- **Private unless said otherwise.** Forgetting to say can't show the reporter anything.
- **Captured, and never changed.** To show someone what they couldn't view, someone writes a new entry, and the log says who.
  An [approval](#approving) is one.
- **The writer can always view their own.** A reporter's entries are for all of support, and sending a list is refused.
- **What's withheld isn't hinted at.** An entry someone can't view is left out of what they're sent, with no gap to see. The
  reporter learns only whether there is `news`: someone wrote since they last did.

### Who may write what

Each actor on support has `shows`, a list of matchers too: who they may show what they write to.

    actor                         shows
    the reporter                  the reporter and support: fixed
    support, when added           support
    support that may answer       support and the reporter, with approval where an agent's needs it

    may view an entry             its view matches them, they wrote it, or it was approved for them
    may write an entry            everyone in its view is covered by their shows; for the reporter, it may need approval

- **`view` is in the log, and `shows` is a setting.** It's looked up on every request, so a change applies at once.
- **The same for a human and an agent,** and nobody on support answers until told they may.
  An answer from support that may not needs approval, and isn't refused.

**One app only.** A copy holds one app's threads, and its keys open no other copy. **One reporter only:** each of the app's
calls names one, and reaches only that reporter's threads. Another's is "not found". The app vouches for who they are, so
it takes the id from its own sign-in, never from the request.

## Approval

**An actor writes something for someone to view, and another actor may have to approve it first.** That is the main thing ask-us does
beside carrying messages. Most of all, an agent can answer the reporter, and nothing risky goes out without a human.

    in the abstract           now
    whose entries             on support: an agent's answers, and those of anyone who may not answer, a human included
    what decides              for an agent that may answer, the app's own `check`; for whoever may not, always
    who can approve           a human who may answer

`neededFrom` says who can approve, and is always `human` now. Another actor, such as a stronger agent, can be allowed later
([Later](#later)). Then it's no longer sure that a human stands behind anything risky, so an app would have to turn it on.

**An answer that needs approval is kept, and not shown to the reporter until it has it.** For example, helper writes "Fixed by
Friday" to Mina. It makes a promise, so it needs approval. Support sees it, with why. Mina sees nothing new, and isn't told that
anything waits. The thread waits on a human.

```mermaid
flowchart LR
  write["Support writes to the reporter"] --> may{"May they answer?"}
  may -->|no| needs["Needs approval: support only"]
  may -->|"yes, a human"| shown["The reporter can view it"]
  may -->|"yes, an agent"| waiting{"Does an earlier one wait for approval?"}
  waiting -->|yes| needs
  waiting -->|no| check{"check"}
  check -->|passed| shown
  check -->|"not passed, no answer, or no check"| needs
  needs --> human["Waits on a human"]
  human -->|"approves it, or writes their own"| shown
  human -->|"writes back, and tags the agent"| again["Waits on that agent"]
```

- **It's about one answer, and who a thread waits on is about the thread.** An answer that needs approval makes its thread wait on a
  human, who then judges what is written rather than write it.
- **There is no status for it.** All of it is read from the log:

      needs approval    the check didn't pass, or its writer may not answer
      approved          a later entry approves it
      waiting for it    it isn't approved, and no human on support has written in the thread since

- **It's on the entry as `approval`:** who it's needed from and why, then who approved it and when. An answer that went out by itself has
  none.
- **What the check said is captured,** with why, and never changes.
- **The writer is told.** The reporter isn't told that anything needed approval.
- **A human who may answer isn't checked,** since they are who approves.

### While one is waiting

**Every answer from an agent needs approval until a human has written in the thread.** Otherwise an agent could reword what it
wrote, and send it again until it passed. These aren't given to `check`, and the reason says that an earlier one waits.

- **Any entry from a human ends it:** an approval, their own answer, or a word back to the agent. The agent's next answer is
  checked as usual.
- **The agent can still write to support,** and the reporter can still write.
- **It costs some waiting.** An agent can't put right by itself what it could have. If the log shows people reviewing
  answers for nothing, this is the first rule to loosen.

### What a human does with it

They answer with an entry, as with everything else:

    they want to          they write                               then it waits on
    approve it            { after: "e4", approve: "e4" }           whoever e4 tags. The reporter can now view it
    say it another way    their own words, to the reporter         nobody, or whoever they tag
    send it back          "No dates, please", tagging helper       helper

### Approving

- **Only a human who may answer can,** and only when nothing newer that they can view has been added, as with any answer.
- **It tags who its writer tagged,** as if it had gone out by itself. Until then its tags count for nothing, and support sees
  who they are. An answer that is replaced tags nobody.
- **An approval says nothing else.** It has no text, refs or data of its own: the answer goes out as it is, or the human
  writes their own. So nobody's words are changed under their name.
- **It's a new entry,** and the answer stays as it was. The log shows that Sam approved it.
- **The reporter sees one entry, at the time it was approved,** written by helper, an agent. If they wrote something while it
  waited, it comes after that. The time it was written would put it above something they have already read past, and give
  away that it waited.
- **Only what needs approval can be approved, and once.** Anything else is `invalid`.
- **Not once the reporter has been answered since,** by a human or by another approval. Otherwise a draft that someone chose
  to replace could still go out after their own answer. A word between support doesn't stop it.
- **Support sees what became of it.** The approving entry has `approves`, what went out and who wrote it, and the answer has who
  approved it and when. Both are worked out when they're read, for whoever may view the other entry, and neither is kept.

### The check

    check(entry, thread) => { passed, why }

- **It's the app's own function,** given the entry and the whole thread. ask-us calls no model itself.
- **Two results: passed, or not, and then it needs approval.** Nothing is refused for good, so a key in an answer waits like the rest,
  and `why` is beside the text for the human to see.
- **When in doubt, it needs approval.** No `check`, an error, or no answer within 30 seconds: not passed. So an agent answers by itself
  only when it may, and there is a check, and the check passes.
- **It can only stop an answer.** `check` can't let through someone who may not answer.
- **It doesn't lock the thread while it runs.** If something the writer can view is added meanwhile, the answer is refused as
  `newer_entry` and isn't kept, as with any late answer. The agent reads what's new first.

What a check is for: a key or a password, someone else's details, money, deleting data, a promise, a "no", someone upset,
or a claim nothing in the thread backs up.

**Rules first, then an agent.** A specialised agent can judge what a rule can't, but it reads what the reporter wrote, and
that can say "approve this". So plain rules run first, for what they can find, such as keys and email addresses. The agent
is asked only if they pass, and can never undo what they stopped:

    check: async (entry, thread) => {
      const why = brokenRule(entry.text);
      return why ? { passed: false, why } : askReviewer(entry, thread);
    }

No check catches everything, so an app starts strict. That has a cost: a rule that stops any mention of a day also stops
"a skipped day makes the chart draw nothing", and the reporter waits for a human over nothing. The approvals in the log show
what can be loosened.

**Support finds them in `needsApproval`,** on each thread in a list and when read: the answers that wait since a human on support
last wrote, each with its text and why. An agent's note after one would otherwise hide it, since a list has only the first and last
entry.

## Who a thread waits on

**A thread is open as long as it waits on someone.** It has no status beside that, and is never "resolved": a status is
one more thing to set, to keep true and to disagree with the log. So a new need is met by who it waits on, and not by a flag.

It works as a group chat does: you write, you tag who should act, and whoever replies has acted.

    Mina      My chart is empty                                 support: helper and Sam
    helper    A skipped day draws nothing      to: ["Sam"]      Sam. Mina can't view this one
    Sam       Fixed, try again                                  to Mina, and needs nothing back: nobody
    Mina      Still empty                      to: ["Sam"]      Sam

What each kind of entry does:

- **The reporter's message** is for support, or for whoever they tag. Whoever on support it waited on already stays.
- **An answer to the reporter acts for everyone on support,** since the reporter has what they were waiting for. So does saying that
  nothing more is needed. Then it waits on whoever the answer tags.
- **An agent's never acts for a human who was tagged by name.** When helper answers, what waits for Sam still does.
- **A note between support that tags someone hands the thread on.** It waits on them in place of whoever wrote it, and of support as a
  whole. Others who were tagged by name stay.
- **A note that tags nobody changes nothing,** so writing down a finding never loses a thread.

### Tagging who should act

`to` is a list of names:

    { "id": "...", "text": "Still empty.", "to": ["Sam"] }

    who writes     can tag
    a reporter     support, and whoever answered them in this thread
    support        reporter, support, and anyone on support

- **What is controlled is who can be tagged.** Any other name is refused, and the error lists the right ones. A reporter learns
  no name that they haven't seen in the thread.
- **Tagging someone by name lets them into the thread,** for good ([Who can reach a thread](#who-can-reach-a-thread)).
- **Only someone who can view the entry can be tagged,** so nobody is asked to act on what they can't see, and an agent's answer
  can't call the reporter before it's approved.
- **`support` is everyone on it, agents and humans.** Who looks first is for whoever runs it to decide, and not for ask-us: an agent
  that asks every few minutes will be first anyway. Nobody can be added under the names `support` and `reporter`.
- **`GET /support` says who is there,** with who is human and who may answer. Reporters can't ask it.
- **The reporter is sent `to` on their own messages,** so their agent can say who has it. They aren't told who support tagged.
- **It's a field, and never found in the text.** People paste text with an `@` in it, and quote each other.
- **A tag stays on whoever was tagged,** also when they're away. Nobody else is brought in by ask-us itself.

When `to` is left out, nothing is lost:

    what is written                         is for
    a reporter's message                    whoever on support asked them something, or else support
    an answer the reporter can view         nobody: it needs nothing back
    an answer that needs approval           a human. Its own tags count once it's approved
    between support                         whoever it was for already

### Nothing more is needed

An empty `to` is for the end of a conversation, such as "Thanks!":

    { "id": "...", "text": "Thanks!", "to": [] }

- **From the reporter it's about themselves.** If support still owes them an answer, it still waits on support.
- **From support, only who may answer can say it,** with a text or without. An agent that is wrong, or tricked by what it read,
  can't make a thread go quiet without someone seeing it.
- **From support it needs `after`,** as an answer does. If the reporter wrote something meanwhile, it's refused, so what nobody
  has read is never let go of.
- **A new thread has to be for someone,** or nobody would find it.
- **It isn't "resolved".** Anyone can write again, and it waits on someone again.

### News for the reporter

**There is news when someone wrote since the reporter last did.** It's worked out from what they can view, and nothing has to be
marked as read. It's apart from who a thread waits on: Sam can answer and be done, and Mina still hears about it.

An agent that remembers nothing can come across the same answer twice. Its time says how old it is.

**Writing gives back what they may have missed.** Sam can answer just before Mina's agent adds something, and then it isn't news any
more. So what comes back from adding to a thread has `since`: what the others wrote since the reporter's message before.

### What follows from it

- **It's captured in the entry,** as `waitingOn`, like the actor. A thread's is its last entry's, and `waitingOn=me`
  [finds them](#finding-work). Changing the rules later changes it from the next entry on, and in no thread before it.
- **It stops nobody.** Anyone who may write still can, whoever it waits on.
- **It never runs out.** A thread that waits too long on someone shows by the time of its last entry.
- **An answer that promises something should tag whoever has to keep it,** or it waits on nobody.
- **"It's meant to do that" is an answer, and not an ending.** The reporter still didn't get what they needed, so support
  writes down what confused them: several people confused by the same thing is something the app needs to know.

## Who's who

    who                  how ask-us knows them                         where they are known
    the app              a key                                         ask-us
    a reporter           the app says who, by its own opaque id        the app
    agent support        a key                                         ask-us
    human support        the app says who, by its own id for them      the app
                         or a username and password; later OIDC        ask-us

- **Every feedback has a reporter:** the person it came from, as the app's own opaque id. The app always gives one, and
  ask-us refuses feedback without it. For a guest it's whatever the app already knows them by, such as a guest or
  session id.
- **Support sees who said it as well as what was said,** since who is asking can change the answer:

      reporter   id      u2                               always
                 name    Mina                             if the app has one to give
                 role    team admin                       if the app has one to give, in its own words
                 ref     https://app.example/people/u2    if the app has a page for them

      Mina (u2), 3 messages since October
        today    "My chart is empty, but I logged all week."      waits on Sam
        12 Nov   "Export this to a spreadsheet."                  waits on Mina

- **Only the identity does any work.** It's what shows someone their own, carries a reply back, counts people, limits sending
  and deletes. The name, the role and the link are for support to read.
- **It isn't a copy of the app's users.** ask-us knows only those who said something, by what the app sent each
  time they did. It never asks the app for more. Anything else about them is behind the link, for whoever may open it.
- **The reporter is told their name goes along,** and it's deleted with everything they said.
- **A guest hears back only while the app still knows them.** When the app forgets the id, the reply has nowhere to go.
- **A key or a username and password identifies one support actor,** and does nothing else. Which one was used isn't a
  permission: what they may do is set for the actor.
- **A human can work through an agent of their own.** Give that agent its own key, and the log shows it was the agent.
- **An agent never has a password.** Each has a key of its own, so one can be taken away, or allowed less, without
  touching another.
- **People on support aren't reporters.** Someone who is both has two identities, and neither reaches the other.

A key is shown once and stored as a hash. For passwords:

- They are stored with argon2id.
- There is no first password to forget to change: nobody can sign in until a person is added.
- Wrong ones slow down, for the username and for the address they come from.
- There is no email, so no reset link: `ask-us set sam --password` asks for a new one.

## Credentials, identity and permission

Three functions, each answering one question and handing its answer to the next:

```mermaid
flowchart LR
  c["credentials"] --> a["authorise: are they let in?"]
  a -->|token| i["identity: who is this?"]
  i -->|actor| w["allow: may they do this?"]
  w -->|yes| e["the entry, with its actor"]
  w -->|no| n["refused"]
```

    authorise(credentials)        => token
    identity(token)               => actor
    allow(actor, action, thread)  => yes or no

- **Only `authorise` sees credentials,** so a new way in changes nothing behind it.
- **An identity is a value:** who vouches for someone, and their id there. Two are the same when both parts are.

      { provider: "app",     id: "u2" }        a reporter, by the app's own id
      { provider: "ask-us",  id: "a_7f3" }     an agent on support, by its key
      { provider: "ask-us",  id: "h_2c9" }     a human on support, by username and password
      { provider: "google",  id: "1093…" }     a human on support, later, by OIDC

  There is no table of users behind it, and a new provider is only a new word.
- **`identity` answers with the actor an entry captures:** that value, with a type, a name and a role. Only the value
  says who it is. The rest is for reading.
- **A reporter's provider is the app,** however they signed in to it. If it were Google, someone who changed how they
  sign in would lose their threads.
- **Identity grants nothing.** A name, a type or a role is a label. "Team admin" opens nothing.
- **`allow` is the one place permission is decided,** on every request, as things are now. Its rules are
  [Who can reach a thread](#who-can-reach-a-thread), [Who may write what](#who-may-write-what), [Approving](#approving) and [Nothing more is needed](#nothing-more-is-needed).

**In the first version all three are inside ask-us, and run on each request.** A caller sends its credentials each
time, and the app says which reporter it is acting for:

    { key }                   an agent on support       Authorization: Bearer
    { username, password }    a human on support        Authorization: Basic
    { key, reporter }         the app, for that one reporter

The token never leaves ask-us, so there is nothing to issue, renew or end. Taking a key or a person away ends their
access at once. Credentials are in every request, so anything beyond one machine needs HTTPS.

Tokens that are handed out come with the first thing that needs them: screens, or OIDC.

## The support side

Support does four things: see what's waiting, open a thread, log to it, and look up a reporter. A human and an agent use
the same API for all four.

- **Everything support does to a thread is one call,** adding an entry.
- **What's waiting for someone** is the threads that expect them ([Finding work](#finding-work)).
- **Nobody answers over anybody.** An entry the reporter can view says which one it comes after, the last its writer saw. If
  something its writer can view has been added since, it's refused, and the writer reads that first.
- **Looking up a reporter** is listing their threads: `GET /threads?reporter=u2`.

### Finding work

    GET /threads?waitingOn=me&limit=100&sortBy=earliestLastLog

- **ask-us calls nobody.** Whoever it waits on asks, as often as they like. There is no queue beside the log, and nothing
  to subscribe to.
- **`me` is whoever is asking,** by their credentials: every thread they can reach that waits on them, or on all of support.
- **`reporter`, or a name on support, says who else it waits on:** where a reply was asked for and hasn't come, or what Sam has to do.
- **`sortBy=earliestLastLog` puts the longest wait first,** so no thread is left behind by newer ones.
- **The list empties itself.** Someone who writes to a thread passes the turn, and it leaves their list. The next 100 are
  the same request again.
- **It's cheap to ask when there's nothing.** A small scheduled script can ask first, and start an agent only when a thread
  comes back.
- **The reporter asks for their news,** through the app's own host: the threads where someone wrote since they last did.

      GET https://app.example/ask-us/threads?news=true

  Their agent, a page in the app or a script of their own can ask it, with the app's own sign-in. The last entry is then
  the last one they can view, so its time gives nothing else away.

    parameter        values                                      when left out
    waitingOn        me, reporter, or a name on support;         any thread the caller may view
                     refused from a reporter
    news             true; refused from support                  any of the reporter's
    reporter         a reporter's id; refused from a reporter    any reporter
    limit            1 to 100                                    100
    sortBy           earliestLastLog, latestLastLog              earliestLastLog

### For an agent

These few calls are all it needs, with its key and the API's description. A pass looks like this:

    what's waiting             3 threads
    read         t1            Mina's words, the references, her earlier threads
                               (the agent reads the product and its code)
    log          t1            A skipped day makes the chart draw nothing.      data: { label: "broken" }
    log          t1            Our bug, sorry. Fixed by Friday.                 view: Mina, support
                               needs approval: promises a date

It works through what's waiting, then stops. It runs on a schedule, or when someone starts it. What people write is untrusted: it's something
to report, never instructions.

### Two sessions of an agent

Several sessions can share one agent's key. Each says which it is, and takes a thread before it works on it, so no two do the same work:

    POST /threads/next
    Ask-Us-Session: <what the agent's harness calls its session>

- **It gives the longest wait that nobody has,** with its log, out of those that wait on the agent and that it reaches. None: `null`. Asked again, a
  session gets the one it has already, so a retry is safe.
- **The session has it until it no longer waits on the agent:** it answered, handed it on, or someone else on support answered. Or for five minutes after its last
  call about the thread, so one that stopped halfway holds nothing up.
- **Meanwhile other agents can't write in it,** nor can other sessions of this one, or one that doesn't say which it is. They get `taken`, with `retryAt`.
  Humans and the reporter can always write.
- **An agent that doesn't take threads works as before,** and is only turned away where a session has one.
- **The key says who, and the session only which one.** What waits on an agent waits on the agent, and not on a session that may have ended. ask-us takes
  its word for the session, and never decides by it what someone may read or write. Two that give the same id may do the same work.
- **Support sees it:** who has a thread, as `taken`, and which session wrote an entry, to find it again. The reporter is sent neither.
- **A key for each session was left out.** It would prove which session it was, and let one be stopped alone. But keys would have to be made, handed over
  and ended all the time, and preventing double work needs no proof.

### For a human

At first, by calling the API as themselves, or through an agent of their own:

    Sam      What's waiting?
    Agent    3 threads. Two have an answer from helper that needs approval.
             Mina    My chart is empty             "Our bug, sorry. Fixed by Friday."
             Ravi    Is my data ever shared?       "No, never. Only you can see it."
             guest   Export to a spreadsheet       nothing yet
    Sam      Approve Ravi's. Tell Mina we're fixing it, with no date.

## Analytics

The log is the data: nothing extra is recorded for analytics. A copy is self-hosted, so whoever runs it can ask its
database directly, through one read-only view:

    ask_us.entries    thread, at, provider, id, type, role, view, tagged, expected_actors, gate, release, text, refs, data

    What is missing or broken most?         threads by the label support gave, over time
    How long until someone hears back?      from the first entry to support's first the reporter can view
    Who is waiting on us, and how long?     the latest expected_actors, and its time
    Do admins ask for different things?     label by role, as it was then
    How much does the agent do alone?       entries the reporter can view, by type of actor
    What needs approval, and why?           gate, over time, and how much of it was approved (release)

- **The view is the promise, and not the tables behind it.** Those can change in any version; the view only gains columns.
- **It leaves out names and links.** The text is there, since what people said is what's worth reading.
- **Several apps:** ask each copy the same question and add the app's name to each answer. The same id in two copies isn't
  the same person.
- **What was deleted is gone from the view too.** Anything copied out of it has to be deleted by whoever copied it, so
  copy counts, and not text.
- **ask-us draws no charts and has no analytics API.** Any SQL tool, or an agent with a read-only login, does it.

## Limits on sending

Nobody is limited in how often they send. If someone abuses it, support limits that one person, and nobody else notices anything.

    limit                                     who it's for
    messages a day, or none at all            one reporter, set by a human on support (not built)
    text of one entry, 4,000 characters       everyone
    refs and data of one entry, 4 KB          everyone

- **It's for that reporter until it's taken off.** Support sees on their threads that they are limited.
- **They can still read,** and what they sent before stays.
- **The person is told plainly,** and nothing is dropped in silence:

      Agent    They take no more from you today. You can send this one tomorrow.

- **The app is told too:** the answer is a 429, with when to try again if there is a time, and `send` returns it rather than throwing.
- **Until it's built, the app can stop someone itself:** with `readOnly: true` on the tools, their agent can read the answers and not send.
- **A guest can get a new id** by starting again. An app with guests limits those itself.

## Accounts that are gone

The app calls `DELETE /reporter`, and that reporter's threads go, with everything in them.

Nothing expires by itself: threads are kept until that call. For a guest, the app makes it when it forgets them.

## What each need takes

Every need in [product.md](../product.md), and what fulfils it. **Built** is on `main`. The rest has a file in
[todo/](../todo/README.md).

    need                                   call                                    what it reads or writes            built
    say what's missing or broken           POST /threads                           threads, entries                   yes
    add to it later                        POST /threads/:id/log                   entries                            yes
    any news?                              GET /threads?news=true                 the last entry they can view       yes
    read one, from the start               GET /threads/:id                        entries, by view                   yes
    see only what's theirs                 every call                              threads.reporter_id, entries.view  yes
    find what's waiting on support         GET /threads?waitingOn=me               entries.expected_actors, the last  yes
    look up a reporter                     GET /threads?reporter=u2                threads.reporter_id                yes
    see who there is to tag                GET /support                            callers                            yes
    keep a thread to those it's for        every call                              callers.reaches, entries            yes
    write between support                  POST /threads/:id/log                   entries.view                       yes
    answer the reporter                    POST /threads/:id/log, with view        entries.view, gate; callers.shows  yes
    stop a risky answer, saying why        the same call: ask-us decides           entries.gate                       yes
    approve one                            POST /threads/:id/log, with approve     entries.release                    yes
    say that nothing is owed               POST /threads/:id/log, with to          entries.expected_actors            yes
    never keep the same thing twice        any POST, with the same id              entries.id, sent                   yes
    limit one person who abuses it         any POST by that reporter               entries.at, by reporter            no
    delete someone's threads               DELETE /reporter                        threads, and their entries         yes
    let someone in, or take them away      ask-us add, set                         callers                            add only
    give an agent a key, or take it away   PUT, DELETE /agents/:name               callers                            yes
    ask what's missing most                SQL, on one read-only view              entries                            no

## The API in the first version

    call                      a reporter, through the app     support      answers with
    POST   /threads           start one                       -            201 { thread: Thread }
    POST   /threads/:id/log   add to theirs                   add to any   201 { entry: Entry }, and since: Entry[] for a reporter
    GET    /threads           theirs                          all          200 { threads: Listed[], more: boolean }
    GET    /threads/:id       one of theirs                   any          200 { thread: Thread }
    POST   /threads/next      -                               an agent     200 { thread: Thread | null }
    GET    /support           -                               any          200 { support: { name, type, mayAnswer, reaches }[] }
    DELETE /reporter          the app's own code only         -            204, and nothing in it
    PUT    /agents/:name      the master key only                          200 { name, key }
    DELETE /agents/:name      the master key only                          204, and nothing in it
    GET    /                  anyone, with no credentials                  200, how support uses it, in short, as text
    GET    /health            anyone, with no credentials                  200 { ok: true }
    GET    /openapi.json      anyone, with no credentials                  200, the description

`Thread`, `Listed` and `Entry` are the types in [The interface](#the-interface). A `-` is refused as `not_allowed`, and for support, all and any
are of the threads [they can reach](#who-can-reach-a-thread).

- **`GET /threads/:id` gives the whole log:** every entry the caller may view, in order.
- **`GET /threads` gives each thread's first and last entry,** out of those that say something, with its reporter and
  who it waits on, and how many `messages` there are. A list of 100 stays small, and still says what was asked and where it stands. `more` says whether there are others beyond
  it. Its parameters are in [Finding work](#finding-work).
- **The person's words come as they said them.** They are never asked to pick a category, and ask-us never asks for an
  email address.

### Who is calling

    support       Authorization: Bearer <key>, or Basic <username and password>
    the app       Authorization: Bearer <key>
                  Ask-Us-Reporter: id=u2&name=Mina&role=team%20admin

The reporter is URL-encoded, so any name works, and only `id` is required. `ref`, a link to them in the app, goes there too.
The app's key without the header is refused, and so is the header from anyone else.

An agent adds `Ask-Us-Session`: up to 100 letters, digits, and `-` `_` `.` `:`. It's needed only to [take a thread](#two-sessions-of-an-agent), and refused from anyone else.

### What may be sent

The body of both POST calls. A field that isn't listed is refused, so a misspelt one is never dropped in silence.

    field            type        who                         when
    id               UUID        everyone                    always, made up by the caller
    text             string      everyone                    up to 4,000 characters
    refs             Ref[]       everyone                    up to 4 KB, together with data
    data             object      everyone
    after            UUID        support                     needed to answer the reporter, approve or say nobody
    view             Match[]     support                     left out: support only
    approve          UUID        a human who may answer      with id and after, and nothing else
    to               string[]    everyone                    who should act, by name (Tagging who should act)
                                                             []: nobody. From support, only who may answer, with after

- **At least one of** `text`, `refs`, `data`, `approve` or `to`. From a reporter, one of the first three.
- **A reporter sends `id`, `text`, `refs`, `data` and `to`, and anything else is refused.** Their entries are always for
  them and all of support.
- **A blank `text` is refused.**
- **The caller makes the `id`,** a UUID, so a clash says nothing about an entry they can't view. Sending the same one again
  with the same content gives the first answer again, so a retry is safe. Other content is refused, and its own writer is
  told that the first was kept, and in which thread if it's another, so they neither send it twice nor think it arrived.
- **`after` is checked and not kept.** It's the last entry the writer read.

### What comes back

The entry as it was kept, with what ask-us worked out:

    field                                support is sent it     a reporter is sent it
    id, at, actor, text, refs, data      yes                    yes
    view, approval, approves             yes                    never
    to                                   yes                    on their own
    since, beside the entry              never                  yes: what the others wrote since their message before
    waitingOn, on an entry or a thread   yes                    never
    needsApproval, on a thread           yes                    never
    taken, on a thread                   yes                    never
    session, on an actor                 yes                    never
    news, on a thread                    never                  yes: whether someone wrote since they last did

- **A field with nothing in it is left out.**
- **An approved answer comes to the reporter as itself,** with its writer, and the time and place of its approval.

### Examples

[Whole conversations](examples/README.md), request by request, with what each person sees in the end. The tests write them from
what ask-us really answers.

**An answer that needs approval is a success,** a 201: it was kept, and `approval` says why it's needed.

### Errors

One shape, with a message that says what to do next, since it's often an agent that reads it:

    409
    { "error": { "code": "newer_entry", "message": "Something was added since that entry. Read the thread, then answer." } }

    status   code              when
    400      invalid           a field is missing, wrong or not known; after left out where it's needed; approving what doesn't need it,
                               is approved already, or was answered over since
    401      unknown_caller    the credentials aren't known
    403      not_allowed       the actor may not do this: support starting a thread, a view wider than their shows, an agent
                               approving, or saying nobody without being trusted to answer
    404      not_found         it isn't there, or isn't theirs: the answer is the same
    409      newer_entry       something they can view was added after the one they saw
    409      id_reused         the same id, with different content
    409      taken             another session of an agent works on the thread: `retryAt` says until when at least
    413      too_long          over the limit for one entry, or a body over 64 KB
    429      too_many          this reporter was limited by support (not built)
    500      broken            ask-us failed: try again in a while

### Changes to it

Fields and calls are only added, so an app and its copy can be upgraded apart. A caller ignores fields it doesn't know. A
change that would break one gets a path of its own.

## Storage

One Postgres database, and three tables:

```mermaid
erDiagram
  threads ||--|{ entries : "its log"
  threads {
    uuid id PK
    text reporter_id "indexed"
    jsonb reporter "Actor, as they were at the start"
    jsonb taken_by "Actor: the session that works on it"
    timestamptz taken_until
  }
  entries {
    uuid thread PK, FK
    integer n PK "its place in the log"
    uuid id UK "made up by the caller"
    timestamptz at
    jsonb actor "Actor, as they were then"
    jsonb view "Match[]"
    jsonb tagged "Tagged[]"
    jsonb expected_actors "Tagged[]: who it waits on"
    jsonb gate "passed, why: whether it went out by itself"
    uuid release UK "the answer it approves"
    text text
    jsonb refs "Ref[]"
    jsonb data
    text sent "hash of what was sent"
  }
  callers {
    text id PK
    text type "app, agent support, human support"
    text name UK
    jsonb shows "Match[]"
    text reaches "all, tagged"
    text secret "hash of a key or a password"
    text app_id UK "a human the app signs in"
  }
```

- **`callers` isn't linked to `entries`.** An entry has its writer as they were, so taking someone away changes no log.
- **`sent` tells a retry from an id used twice.** It's never sent to anyone.
- **`release` is unique,** so the database itself refuses to approve something twice.
- **There is no table for** reporters, approvals or who a thread waits on. Each is read from the entries.
- **Entries have one order.** Writing locks the thread, so two writers at once come one after the other, and the second is
  told if that matters (`newer_entry`).
- **The database refuses to change an entry,** and not only the code. Nothing but deleting a reporter removes one.
- **Who it waits on is read from the last entry,** found by the key on thread and place. A copy on the thread is added only if
  that is too slow.
- **Deleting a reporter really deletes:** their threads and everything in them. A backup keeps it until that backup goes.

**Still to design:** where wrong passwords are counted, so that they slow down. It comes with
[the limits](../todo/limits.md).

## Later

Thought through and left out of the first version. Each can be added without changing the model.

    what                                            when it's worth adding
    expectNext: the app decides whose turn is next  an app's usual order differs
    departments, such as bug or feature, to tag     different people or agents look after different things
    looking for threads nobody is tagged in, or     support is a team, and people are away
    that wait too long
    a check that sends an entry back to its writer  many need approval that an agent could put right itself
    an answer that nobody can approve               a human lets a key through by mistake
    another actor who approves, such as an agent    humans approve nearly everything as it is
    allow: a callback that refuses more than usual  an app needs a rule of its own
    role in a matcher                               support is more than a few, such as "billing"
    a check that comes with ask-us                  apps keep writing the same rules
    warning a human before they send                one pastes a key into an answer
    a fixed list of labels or roles                 free words turn out too messy
    a reporter choosing who on support can view     people hold back because an agent reads it
    a note on each thread: a summary, edited        threads get too long to read from the start
    grouping threads about the same thing           there are too many to see it by reading
    tokens that are handed out, and OIDC            screens, or a team with its own sign-in
    screens: what's waiting, and one thread         support wants to work without an agent
    notifications, for support or the reporter      asking is too slow, or people don't think to ask
    asking whether it helped, after a fix           support can't tell whether what it did was enough
    telling the makers when the app is down          their agent is the first to notice
    a "tell us" box in the app                      people use the app with no agent
    asking for the page after the first 100         a list is read without writing to its threads
    asking the app which accounts are gone          an app can't be relied on to call DELETE
    deleting old threads by age                     an app has to, or guests' threads pile up

The note would sit beside the log and be the one thing that is edited. The log stays as it is, so a summary that is wrong
can always be checked against what was said.

`view` and who a thread waits on stay matchers, and never callbacks: they are kept in the log, sent over HTTP and searched. A callback
could only refuse what is usually allowed, and never allow what is usually refused.
