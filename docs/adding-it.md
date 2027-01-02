# Adding ask-us to an app

All that an app on Node 24 or newer writes, with every import. How it works behind that is in [the design](design.md).

```mermaid
flowchart LR
  users["People's agents"] -->|"2. ask, and get news"| ask
  subgraph app["Your app's server"]
    ask["1. ask-us"]
  end
  you["Your own agent"] -->|"3. answer"| ask
  ask --> db[("Your Postgres")]
```

The numbers are the steps below.

```bash
npm install ask-us
```

## 1. Start it, inside your server

```ts
import { askUs } from "ask-us";
import { createAskUs } from "ask-us/server";

export const makers = createAskUs({ database: process.env.DATABASE_URL });   // your own Postgres, once for the whole server
export const feedback = askUs(makers);
```

- **It makes its own tables,** at the first request, in a schema named `ask_us`. There is nothing to migrate, and the database user
  has to be allowed to create a schema.
- **It takes an address and opens its own connections,** at most 10, and only while they're used. It can't use a pool or client of yours.
- **No key, no address, no other service.** If the database is down your app carries on.
- **`await makers.close()`** when your server stops, once it takes no more requests. It waits for what is being read or written, and whatever
  starts after it fails.

## 2. Let people's agents reach you

```mermaid
flowchart LR
  agent["Someone's agent"] --> has{"Your app has"}
  has -->|an MCP server| tools["feedbackTools: two more tools on it"]
  has -->|no MCP server| mcp["askUsMcp: one route"]
  has -->|"an API, too"| proxy["askUsProxy: one route"]
```

**Your app has an MCP server.** Where you make the server for whoever is signed in, add two tools: `tell_the_makers` and `any_news`.

```ts
import { feedbackTools } from "ask-us/mcp";

feedbackTools(server, { feedback, reporter: { id: user.id, name: user.name } });      // it calls server.registerTool itself
```

- `server` is an `McpServer` from `@modelcontextprotocol/sdk` or `@modelcontextprotocol/server`. Make one for each request or session: the
  reporter is fixed when the tools are added.
- `reporter.id` is your own id for the user, one that never changes. `name`, `role` and `ref` (a link to them in your app) are optional, and
  kept with each message as they were then. All four are text. Without an id that is, such as when nobody is signed in, nothing is sent or read.
- `readOnly: true` leaves out `tell_the_makers`, for a connection that may only read, such as a token without your scope for writing.
- It's done when it returns: there is nothing to await.

**It has none.** One route is a whole MCP server with those two tools:

```ts
import { askUsMcp } from "ask-us/mcp";

const mcp = askUsMcp({ ...makers, reporter: (request) => signedIn(request) });        // your sign-in: { id, name }, or undefined: 401
```

**For your API too,** a route that passes calls on. `GET` on it says how to use it:

```ts
import { askUsProxy } from "ask-us/proxy";

const proxy = askUsProxy({ ...makers, reporter: (request) => signedIn(request) });    // at any path, such as /ask-us and all below it
```

Both take a web-standard `Request` and give a `Promise<Response>`: `(c) => proxy(c.req.raw)` in Hono, or as they are where a handler is one.

## 3. Answer, from your own agent

On the same MCP server, for whoever of you is on support. Your app decides who that is, and ask-us believes it:

```ts
import { supportTools } from "ask-us/mcp";

if (user.id === ownerId) supportTools(server, { as: makers.support({ id: user.id, name: "Sam", reaches: "all" }) });
```

`id` is your own id for them, one that never changes: it's who they are, whatever they're called. `name` is how others on support tag them, and what
the person who asked sees. So give each of you a different one: a name that someone else there has is refused.

`reaches: "all"` is every thread, and someone has to have that. With `"tagged"`, which is what someone new gets if you leave it out, they see only the
threads where they were tagged by name. They can be tagged once they've used one of these tools.

It adds `support_inbox`, `support_note`, `support_answer` and `support_approve`. What your agent sends there, it sends as you, so let it ask you
each time for the last two. Then ask your agent "is anything waiting for me?".

**A page for you, too,** if you'd rather read and answer in a browser: what waits for you, each thread, answering, and approving what an agent wrote.
Make it once, and give it every request at the address you choose and below it, behind your own sign-in:

```ts
import { supportPage } from "ask-us/page";

const page = supportPage({ at: "/support", app: "Your app" });                        // also: icon and signOut, paths of yours

// GET and POST, at /support and /support/*
if (user.id !== ownerId) return new Response("Not found", { status: 404 });
return page(request, { name: "Sam", as: makers.support({ id: user.id, name: "Sam", reaches: "all" }) });
```

- **Who gets in is yours to decide:** it lets in whoever you call it for. Use the same `id` and `name` as for the tools, so that they're one person.
- **Your agent can tell you where it is:** give `supportTools` a function that says so, `page: () => "https://your-app.example/support"`, since only
  your app knows its own hostname. Then each answer of `support_inbox` ends with that address.
- **Nothing more to install or build.** Its files come with the package and are served from the same address. Sign in whoever isn't, in your own way.
- **Another site can't write through it:** it takes only what it sent itself.

**An agent that answers by itself** gets a key of its own, and uses the API: serve `makers.handle(request)` at an address, and
`GET /` there tells it everything.

```bash
DATABASE_URL=... npx ask-us add agent helper --shows support,reporter        # prints its key, once
```

To do that over the API instead, give `createAskUs` a `masterKey`, and send it with `PUT /agents/helper`: [the master key](design.md#running-it).

**Don't add a human with a password there** (`ask-us add human`) if that address can be reached from outside: wrong passwords aren't slowed down yet.
Your own people have the tools above, which use none.

## 4. Say which answers need a human

Only for agents that answer by themselves. Without this, all of their answers wait for a human on support to approve them.

```mermaid
flowchart LR
  answer["An agent's answer"] --> check{"Your check"}
  check -->|passed| sent["They get it"]
  check -->|"not passed, or no check"| person["A human approves it"]
  person --> sent
```

```ts
createAskUs({
  database: process.env.DATABASE_URL,
  check: async (answer, thread) => (/\d/.test(answer.text ?? "") ? { passed: false, why: "has a number in it" } : { passed: true }),
});
```

`answer` has `text`, `refs`, `data` and `actor`. `thread` has `reporter` and the whole `log`. If the check throws or takes over 30 seconds, the
answer waits.

## 5. When someone deletes their account

```ts
const gone = await feedback.for({ id: user.id }).forget();       // { ok: true }, or { ok: false, code, message }
```

It deletes their threads with everything in them, support's answers and notes too. It isn't part of a transaction of yours, so call
it first and delete the user only when `ok` is true. Calling it again does no harm. End their sessions before it: a message sent after it
starts a new thread.

## 6. Tell people, before it's on

ask-us shows people nothing itself, so what they're told is yours to write:

- **Where they let an agent in,** such as your consent page: that it can write to the people who make your app when they say so, and read them the
  answers.
- **An agent that was let in before you said that** wasn't given it. Leave `feedbackTools` out for it until the person agrees: a scope of its own
  tells the two apart.
- **Your privacy page:** what they send is kept, with the id, name, role and link you give with it, until you call `forget()`. Whoever is on
  support reads it, and so do the agents there.

## Your own code can use it too

Nothing here throws. Each answers `{ ok: true, value }` or `{ ok: false, code, message }`.

```ts
const mina = feedback.for({ id: user.id, name: user.name });

await mina.send({ id, text: "My chart is empty." });       // value: { thread, entry, since }
await mina.send({ id, thread, text: "Since Monday." });    // another message, so another id
await mina.threads({ news: true });                        // value: those with an answer they haven't replied to
await mina.thread(thread);                                 // value: { id, news, log }
```

**Each message needs an `id`,** a new UUID that whoever writes it makes up before it's sent. Sent again with the same one, it's kept once. In a form, make
it when the form opens (`crypto.randomUUID()`), and a new one after it was sent. Made when the button is pressed, or on your server, two presses are two messages.

## Try it first

With `@electric-sql/pglite` installed, all of it in memory, with a page that says how to answer. Only with made-up data: that page lets
anyone in. It goes wherever `makers` is above.

```ts
import { PGlite } from "@electric-sql/pglite";
import { devAskUs } from "ask-us/dev";

const makers = await devAskUs(new PGlite(), { at: "/ask-us-support" });       // and serve makers.page(request) at that path, and below it
```

## An app that isn't on Node

Run ask-us as a service of its own (`DATABASE_URL=... PORT=3000 npx ask-us start`), get a key with `npx ask-us add app`, and call its API with it:
[a service of its own](design.md#a-service-of-its-own). From Node, `{ url, key }` goes wherever `makers` is above, but `supportTools` needs it inside the app.
