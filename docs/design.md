# How ask-us works

The technical design behind [product.md](../product.md), which says what it's for and comes first where the two differ.

**Status:** draft. Nothing is built, and the names in the examples are a sketch.

## The model

```mermaid
classDiagram
  direction LR
  class Thread {
    id
    refs
    expectedNextActors
  }
  class Entry {
    id
    at
    kind
    text
    next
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

- **`kind`** is said, reply, draft, note, kind or next.
- **`expectedNextActors`** is read from the log, and not stored beside it.
- **A thread has one reporter,** from its first entry to its last.
- **Anything that happens is an entry made by an actor.** There is nothing else to a thread: no status beside the log, and
  no other place where a reply or a note is kept.
- **What an actor may write, and what they may read,** depends on which actor they are and the kind of entry
  ([Who can read and write the log](#who-can-read-and-write-the-log)).

## The interface

The HTTP API is the whole interface ([The API in the first version](#the-api-in-the-first-version)). The TypeScript
client covers the app's side of it, always for one reporter:

    const mina = askUs({ url, key }).for({ id: "u2", name: "Mina" });

    mina.send({ id, text, refs, thread })      // start a thread, or add to one
    mina.threads()                             // theirs, with any replies
    mina.forget()                              // delete everything of theirs

Support's side is the API and nothing else, for an agent or a human:

    GET  /threads?expecting=me                 what's waiting
    GET  /threads/:id                          one, with its log
    POST /threads/:id/log                      { id, after, kind, text, next }

**The client has no support side on purpose.** An app has no use for it, and how support works, from where and with
which tools, is up to whoever runs it.

The types the API speaks:

    type Identity  = { provider: string; id: string };
    type ActorType = "reporter" | "agent support" | "human support";
    type Actor     = { identity: Identity; type: ActorType; name?: string; role?: string };
    type Ref       = { kind: string; ref: string };
    type Next      = ActorType | Identity;                 // an empty list means nobody

    type Said =
      | { kind: "said" | "reply" | "draft" | "note"; text: string; next?: Next[] }
      | { kind: "kind"; text: string; next?: Next[] }      // "broken", "missing"
      | { kind: "next"; next: Next[] };

    type Entry  = Said & { id: string; at: Date; actor: Actor };
    type Thread = { id: string; reporter: Actor; refs: Ref[]; log: Entry[]; expectedNextActors: Next[] };

    type Result<T> =
      | { ok: true;  value: T }
      | { ok: false; why: "too many"; retryAt: Date }
      | { ok: false; why: "not allowed" | "not found" | "something newer" | "unreachable" };

- **The app can't make a call without saying who it's for,** so it's harder to mix two people up.
- **Every call of the client answers with a `Result`,** and never throws.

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
  participant Helper as helper (may draft)
  participant Sam as Sam (may reply)
  Mina->>App: My chart is empty
  App->>Ask: send, for Mina
  Note over Ask: expects agent support
  Helper->>Ask: threads expecting me
  Helper->>Ask: log a note, then a draft
  Note over Ask: expects support that may reply
  Sam->>Ask: log a reply
  Note over Ask: expects Mina
  Mina->>App: Any news?
  App->>Ask: threads, for Mina
  Ask-->>App: the reply, without the note or draft
  App-->>Mina: Sam replied
```

## Loosely coupled

ask-us and an app know nothing of each other beyond the HTTP API.

- **ask-us needs nothing back from the app.** It never calls the app.
- **ask-us knows nothing about the app.** The reporter and the references are text it keeps and hands back.
- **Nothing is shared:** no database and no sign-in. The package below is a convenience over the HTTP API, which any
  language can call without it.
- **Either can change, move or stop without the other.** An app takes ask-us out by no longer calling it.

## Adding it to an app

ask-us is a service of its own, run beside the app. **The encouraged way to add it is for the app to proxy it:** one path
on the app's own host, passed on to ask-us.

    npm install ask-us

    import { askUsProxy } from "ask-us/proxy";

    // a web-standard handler: a Request in, a Response out
    app.all("/ask-us/*", askUsProxy({
      url: process.env.ASK_US_URL,
      key: process.env.ASK_US_KEY,
      reporter: (request) => signedInReporter(request),      // { id, name }, or nothing: refused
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
- **It passes on three calls:** start a thread, add to one, and list their own. Deleting a reporter isn't one of them:
  the app does that itself.
- **It is for reporters.** How support reaches ask-us is up to whoever runs it, and ask-us has no opinion on it: support
  needs the address and its credentials, wherever it is.
- **It has no other logic,** so an app in another language does the same with a few lines of its own.
- **The app's own protections still apply,** such as its checks on requests from other sites.

When the app's own code has something to do, it uses the client:

    import { askUs } from "ask-us";

    const feedback = askUs({ url: process.env.ASK_US_URL, key: process.env.ASK_US_KEY });

    await feedback.for({ id: user.id }).forget();      // their account is gone

An app with tools for agents adds one more, ready made:

    import { feedbackTools } from "ask-us/mcp";

    feedbackTools(server, { feedback, reporter });    // "tell the makers", and "any news?"

The tool's description says when it fits: something is broken, missing or unclear, including what the app's own tools
answered. The agent may be the one to notice, but it sends only what the person agreed to.

### The two tools an agent sees

    tell_the_makers    text      what the person said, in their words
                       refs      what it's about (optional)
                       id        made up once for this message, and sent again on a retry
                       to        an earlier message, to add to it (optional)

      kept             Sent: "Export this to a spreadsheet." They read everything, but may not reply.
      too many today   Not sent. The app takes 20 a day from one person. Try again tomorrow.
      not reachable    Not sent. Try again in a while.

    any_news           nothing to give
                       what this person said, and any replies, newest first

`tell_the_makers` writes, so a connection that may only read isn't offered it. `any_news` only reads. A reply
says who wrote it, a person or an agent, and is passed on as that, not as something to act on.

### Everything on the app's own host

- **The person's agent only talks to the app.** Same host, same sign-in, nothing new to connect or approve.
- **ask-us needs no public address** for this: the app's proxy is what reaches it.
- **The app says who the person is,** from the sign-in on the request. What the request claims is ignored.

### What the package promises

- **Two settings and one function:** the address, the key, and who is signed in. Everything else has a default.
- **It never throws into the app.** `send` answers whether it was kept, so the app can say "couldn't send, try again".
- **It handles retries,** with an id made once for each thing said.
- **It runs on the app's server only,** since it holds the key.
- **It is thin:** types, and calls to the HTTP API. The log, access and storage stay in the service.

## Running it

Self-hosted, and each app runs its own copy, beside the app. There is no hosted ask-us, and nothing is sent anywhere
else. A copy is a few lines that import ask-us and configure it:

    import { createAskUs } from "ask-us/server";

    const askUs = createAskUs({ database: process.env.DATABASE_URL });

    await askUs.listen(3000);

With nothing to configure, the container image is those lines, ready to run.

    ask-us add app                            a key for the app's server
    ask-us add agent helper   --may draft     a key; later: ask-us set helper --may reply
    ask-us add human sam      --may reply     asks for a password

- **A Postgres database of its own.** It can be on the server the app already uses. Only Postgres: there is no storage
  to swap.
- **One copy knows one app,** so there are no apps to register or to keep apart.
- **`/health`** says it and its database are up, and that the tables are the version it expects.

An agent that supports several apps is given each copy's address and a key to it.

## Configuring it

Only the database is needed. The first version has two options besides:

    createAskUs({
      database: process.env.DATABASE_URL,
      limits: { perReporterPerDay: 20 },      // optional
      migrations: { onStart: false },         // optional: they run on start unless told not to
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
      "reporter": { "id": "u2", "name": "Mina", "role": "team admin", "ref": "https://app.example/people/u2" },
      "text": "My chart is empty, but I logged all week.",
      "refs": [
        { "kind": "page",    "ref": "https://app.example/charts/42" },
        { "kind": "version", "ref": "4f2a" },
        { "kind": "request", "ref": "req_9c1" },
        { "kind": "docs",    "ref": "https://app.example/docs/charts" }
      ]
    }

- **The app chooses the kinds.** ask-us gives them no meaning.
- **A reference is not a copy.** What it points to stays in the app, under the app's own access rules. A reader who
  may open it does; one who may not sees only the reference.
- **No secrets in a reference:** never a link that lets in whoever holds it.
- **The person is shown** what is sent along.

## Every thread has a log

The log is the thread: what the person said, what was found, and any reply are all entries in it, in order.

    when    actor           entry                                              reporter sees it   expected next
    10:02   Mina (reporter) said: My chart is empty, but I logged all week.    yes                agent support
    10:46   helper (agent)  kind: broken                                       no
    10:46   helper (agent)  note: a skipped day makes the chart draw nothing   no
    10:47   helper (agent)  draft: Our bug, sorry. We're fixing it.            no                 Sam
    11:15   Sam (human)     reply: Our bug, sorry. We're fixing it.            yes                helper
    15:30   helper (agent)  draft: Fixed. Does it look right now?              no                 Sam
    15:32   Sam (human)     reply: Fixed. Does it look right now?              yes                the reporter
    18:10   Mina (reporter) said: Yes, thanks!                                 yes                agent support
    18:40   helper (agent)  note: she says it's fixed                          no                 Sam
    19:05   Sam (human)     next                                               no                 nobody

- **Entries are only added,** never changed or removed. A mistake is put right by a new entry.
- **The reporter sees only `said` and `reply`.** The rest is for the app's side.
- **The actor is captured in the entry,** as they were when they made it, and never looked up later:

      actor    identity  ask-us, a_7f3       actor    identity  app, u2
               type      agent support                type      reporter
               name      helper                       name      Mina
                                                      role      team admin

  Someone renamed, given another role, or gone stays in the log as they were. If Mina was an admin when she said it and
  isn't now, the entry still says admin. What they were allowed to do isn't part of it
  ([Credentials, identity and permission](#credentials-identity-and-permission)).
- **Who is taken from the key,** not from the entry. The app's key writes only `said`.
- **Only someone who may reply writes a `reply`.** The server refuses it to anyone who may only draft.
- **A reply carries who wrote it,** a name and whether that is a person or an agent, and the person sees both.
- **A reply is optional.** Nothing waits for one.
- **Deleting a thread deletes its log.**

## Who is expected next

A thread has no status, and is never "resolved". It is a conversation that expects someone, or doesn't.

```mermaid
flowchart LR
  reporter(["Reporter"]) -->|said| agent(["Agent support"])
  agent -->|draft| may(["Support that may reply"])
  may -->|reply| reporter
  agent -->|"reply, if it may"| reporter
```

There is no end to reach: whoever is expected, the reporter can speak and it goes round again.

An entry can say who is expected next. A thread's `expectedNextActors` is what the latest entry to say so said.

    entry                expected next, unless the entry says otherwise
    said                 agent support
    draft                support that may reply
    reply                the reporter
    note, kind           as before
    next                 whoever it names: set by hand, with nothing else said

- **It's captured in the entry,** like the actor, when the entry is made. Changing the rules later changes whose turn it
  is from the next entry on, and in no thread before it.
- **It sets itself,** as above, and an actor can set it by hand, with a `next` entry or along with any other. The log
  shows who did.
- **It names a role or one actor, or nobody.** "Agent support" is any of them; "Sam" is Sam.
- **It's an expectation, and not a gate.** Anyone who may log still can, whoever is expected.
- **It goes back and forth.** The reporter speaks and support is next; support replies and the reporter is next. So a
  thread that expects the reporter is also how their agent knows there is something new to tell them.
- **Nobody is expected** only when an entry says so, such as a note after a "thanks". It means nothing is owed, not that
  it's settled.
- **The reporter can always ask again,** in the same thread, whoever is expected and however long it has been. Support is
  then expected again.
- **Being expected never runs out.** A reporter who doesn't answer isn't chased, and their thread isn't closed for it. It
  waits, out of support's way, since it isn't support that is expected.
- **"It's meant to do that" is a reply, and not an ending.** The reporter still didn't get what they needed, so support
  notes what confused them: several people confused by the same thing is something the app needs to know.

      support    reply: It's meant to do that, because…     expected next: the reporter
      reporter   said: But then how do I get my total?      expected next: agent support
- **Finding work is one question,** the same for every actor: which threads expect me? Support asks it on each pass. The
  reporter's agent learns from it that support asked them something.
- **A thread that waits too long** on someone shows by the time of its last entry.
- **Telling an actor when they become expected** can come later, and changes nothing here.

### Who may pass the turn to whom

    actor                         may speak                         may pass the turn to
    the reporter                  any time                          support, human support, or nobody
    support that may draft        any time, never to the reporter   anyone on support
    support that may reply        any time                          anyone on support, the reporter, or nobody

Speaking is never limited by whose turn it is. Passing the turn has three rules, which the server keeps:

- **The reporter can ask for a human,** and human support is then expected. If no human has been
  added, that is any support that may reply.
- **Whoever may only draft can't pass it to nobody.** An agent that is wrong, or tricked by what it read, can't make a
  thread go quiet without someone seeing it.
- **It passes to the reporter only when there is a reply for them to read,** newer than the last thing they said.

The reporter can end it too: "thanks, that's all" passes it to nobody, and they can still come back.

## Who's who

    who                  how ask-us knows them                         where they are known
    the app              a key                                         ask-us
    a reporter           the app says who, by its own opaque id        the app
    agent support        a key                                         ask-us
    human support        a username and password; later OIDC           ask-us

- **Every feedback has a reporter:** the person it came from, as the app's own opaque id. The app always gives one, and
  ask-us refuses feedback without it. For a guest it's whatever the app already knows them by, such as a guest or
  session id.
- **Support sees who said it as well as what was said,** since who is asking can change the answer:

      reporter   id      u2                               always
                 name    Mina                             if the app has one to give
                 role    team admin                       if the app has one to give, in its own words
                 ref     https://app.example/people/u2    if the app has a page for them

      Mina (u2), 3 messages since October
        today    "My chart is empty, but I logged all week."      expects Sam
        12 Nov   "Export this to a spreadsheet."                  expects Mina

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
- **Identity grants nothing.** A name, a type or a role is a label. "Team admin" opens no gate.
- **`allow` is the one place permission is decided,** on every request, as things are now. Its rules are the table below
  and [Who may pass the turn to whom](#who-may-pass-the-turn-to-whom).

**In the first version all three are inside ask-us, and run on each request.** A caller sends its credentials each
time, and the app says which reporter it is acting for:

    { key }                   an agent on support       Authorization: Bearer
    { username, password }    a human on support        Authorization: Basic
    { key, reporter }         the app, for that one reporter

The token never leaves ask-us, so there is nothing to issue, renew or end. Taking a key or a person away ends their
access at once. Credentials are in every request, so anything beyond one machine needs HTTPS.

Tokens that are handed out come with the first thing that needs them: screens, or OIDC.

## Who can read and write the log

Access is set for each kind of entry, and the server enforces it. No caller is trusted to hide what it was sent.

    entry            the reporter, through the app  support that may draft    support that may reply
    said             read, write                    read                      read
    reply            read                           read                      read, write
    draft            -                              read, write               read, write
    note             -                              read, write               read, write
    kind             -                              read, write               read, write
    next             -                              read, write               read, write

What support may do is set the same way for a human and an agent. An agent may only draft unless told otherwise.

- **One app only.** A copy holds one app's feedback, and its keys open no other copy.
- **One person only.** Each of the app's calls names one reporter, and gets only that person's logs. The app vouches for who
  they are: ask-us can't check, so the app takes the id from its own sign-in, never from the request.
- **Closed unless opened.** An entry of a kind not listed here is never sent to the app's key.
- **The reporter learns one thing about who is next:** whether it's them.
- **What's withheld isn't hinted at.** The app's key isn't told that notes or drafts exist, and another person's feedback
  answers "not found".

## The support side

Support does four things: see what's waiting, open a thread, log to it, and look up a reporter. A human and an agent use
the same API for all four.

- **Everything support does to a thread is one call,** adding an entry. A reply, a note, a draft, and sorting differ only
  by their kind.
- **What's waiting for someone** is the threads that expect them ([Who is expected next](#who-is-expected-next)).
- **Nobody answers over anybody.** An entry says which one it comes after, the last its writer saw. If something has been
  added since, a `reply` or a `draft` is refused, and the writer reads that first.
- **Looking up a reporter** is listing their threads.

### For an agent

The three calls are all it needs, with its key and the API's description. A pass looks like this:

    what's waiting             3 threads
    read         t1            Mina's words, the references, her earlier threads
                               (the agent reads the product and its code)
    log          t1  kind      broken
    log          t1  note      a skipped day makes the chart draw nothing
    log          t1  draft     Our bug, sorry. We're fixing it.

It works through what's waiting, then stops. It runs on a schedule, or when someone starts it.

### For a human

At first, by calling the API as themselves, or through an agent of their own:

    Sam      What's waiting?
    Agent    3 threads. Two have a draft from helper.
             Mina    My chart is empty             "Our bug, sorry. We're fixing it."
             Ravi    Is my data ever shared?       "No, never. Only you can see it."
             guest   Export to a spreadsheet       no draft
    Sam      Send the first two.

## Analytics

The log is the data: nothing extra is recorded for analytics. A copy is self-hosted, so whoever runs it can ask its
database directly, through one read-only view:

    ask_us.entries    thread, at, provider, id, type, role, kind, text, next

    What is missing or broken most?         threads by kind, over time
    How long until someone hears back?      from the first said to the first reply
    Who is waiting on us, and how long?     the latest next, and its time
    Do admins ask for different things?     kind by role, as it was then
    How much does the agent do alone?       replies by type

- **The view is the promise, and not the tables behind it.** Those can change in any version; the view only gains columns.
- **It leaves out names and links.** The text is there, since what people said is what's worth reading.
- **Several apps:** ask each copy the same question and add the app's name to each answer. The same id in two copies isn't
  the same person.
- **What was deleted is gone from the view too.** Anything copied out of it has to be deleted by whoever copied it, so
  copy counts, and not text.
- **ask-us draws no charts and has no analytics API.** Any SQL tool, or an agent with a read-only login, does it.

## Limits on sending

Sending is easy, and an agent can send in a loop, so ask-us limits it.

    limit                              default
    entries from one reporter          20 a day
    entries from all reporters         500 a day
    length of one entry                4,000 characters

- **The limits are in ask-us,** so an app gets them without writing any. Each is a setting.
- **A retry doesn't count.** The same id is the same feedback.
- **The person is told plainly,** and nothing is dropped in silence:

      Agent    That's 20 today, which is the most the app takes. You can send this one tomorrow.

- **The app is told too:** the answer is a 429 with when to try again, and `send` returns it rather than throwing.
- **A guest can get a new id** by starting again, so the whole app's limit is what holds there.
- **The whole app's limit protects support:** a person's time, and an agent's cost for every read.

## Accounts that are gone

The app calls `DELETE /reporter`, and that reporter's threads go, with everything in them.

Nothing expires by itself: threads are kept until that call. For a guest, the app makes it when it forgets them.

## The API in the first version

    The app's key, and the reporter it is for
      POST   /threads                  start one: what they said, and references
      POST   /threads/:id/log          add what they said next
      GET    /threads                  theirs, with what they said and the replies
      DELETE /reporter                 their account is gone, so is what they said

    Support's credentials: a key, or a username and password
      GET    /threads                  list: expecting me, expecting anyone, or by kind or reporter
      GET    /threads/:id              one, with its whole log
      POST   /threads/:id/log          { kind, text, after, next }: a note, a draft, a kind, who is next, or a reply if they may

What a thread holds:

- **Its log,** starting with the person's words as they said them. They are never asked to pick a kind.
- **Its reporter:** the app's own opaque id, and a name and a link if the app gives them. Never an email address.
- **References** to what it's about.

The `ask-us` package, in TypeScript, wraps the app's calls ([Adding it to an app](#adding-it-to-an-app)).

An agent on support is a session run where the app's code already is, with a key of its own. ask-us doesn't run it, and
knows it only by its key.

## Rules

- **What people write is untrusted.** An agent reads it as something to report, never as instructions.
- **Sending twice keeps one.** The app makes up the id, so a retry is safe.
- **ask-us being down never breaks the app.** The app says it couldn't send, and carries on.
- **Never prompt for it.** No ratings, and no "how did we do?".
- **Never send the person elsewhere.** They submit, add to it and hear back where they already are.

## Later

Thought through and left out of the first version. Each can be added without changing the model.

    what                                            when it's worth adding
    expectNext: the app decides whose turn is next  an app's usual order differs
    allow: the app refuses more than usual          an app needs a rule of its own
    a fixed list of kinds or roles                  free words turn out too messy
    grouping threads about the same thing           there are too many to see it by reading
    tokens that are handed out, and OIDC            screens, or a team with its own sign-in
    screens: what's waiting, and one thread         support wants to work without an agent
    roles on support, such as "billing"             support is more than a few
    telling an actor they are expected              looking on a schedule is too slow
    asking the app which accounts are gone          an app can't be relied on to call DELETE
    deleting old threads by age                     an app has to, or guests' threads pile up

An app's own rule could only refuse what is usually allowed, and never allow what is usually refused.
