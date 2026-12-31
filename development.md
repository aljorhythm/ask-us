# Developing ask-us

## Setup

```bash
source commands.sh
ask-us-install     # dependencies, agent skills, git hooks
```

Node is pinned in `.nvmrc` and runs the TypeScript as it is: no build, so imports name the `.ts` file. No secrets are
needed.

## Layout

```text
src/actor.ts          who someone is, and the matchers behind view, next and shows
src/entry.ts          an entry: what may be sent, what is kept, and what each reader is sent back
src/expected.ts       who a thread waits on after an entry
src/check.ts          asks the app's check about an agent's answer, and holds when in doubt
src/store.ts          threads and their logs: starting, adding, reading, listing, deleting
src/callers.ts        the app and support: their keys and passwords, and whose a request's are
src/http.ts           the API: a Request in, a Response out
src/guide.ts          what each side is told at its address, in short
src/filter.ts         which threads to list
src/openapi.ts        the API described, for whoever has only that
src/server.ts         that API on a port
src/dev.ts            an ask-us in memory, to try it in an app
src/pglite.ts         Postgres in memory, behind the same interface as a real one
src/client.ts         the app's side, for its own code
src/proxy.ts          the app's side, on a path of its own
src/mcp.ts            the two tools for a person's agent, and an MCP server with only those
src/reach.ts, body.ts what those share: calling ask-us, and reading a body
src/cli.ts, add.ts    the ask-us command
src/migrate.ts        brings the tables up to date, from the SQL files in src/migrations/
src/sql.ts            the few things ask-us needs of a database
test/                 the tests
docs/design.md        how it works: the model, the API, storage
docs/examples/        whole conversations, written by test/examples.test.ts
docs/adr/             decisions, and why
todo/                 one file for each work item
skills/ask-us-tdd     how to test here
scripts/*.mts         copied from aljorhythm/devtools' shared/ as they are: never edit the copies
```

## Trying it

`ask-us-dev` runs ask-us on localhost:3000 on a Postgres in memory, and a stand-in app in front of it on 3001, over HTTP and MCP, with two agents
and two humans on support. Its check holds an answer that names a day, a time or a price. Everything goes when it stops.

**To have it tested from outside,** give the tester what it prints and nothing else: the addresses, a way in as anyone using
the app, support's credentials, and `/openapi.json`, which describes the API and how it behaves. They need nothing from this
repository, so have them work in an empty folder:

```bash
ask-us-dev | tee /tmp/ask-us-to-test.md
```

On a database of your own:

```bash
export DATABASE_URL=postgres://localhost/ask_us
node src/cli.ts add app                                      # prints its key, once
node src/cli.ts add human sam --shows support,reporter       # asks for a password
node src/cli.ts start
```

## Using it in an app

It isn't published, so an app installs it from git. That writes the JavaScript and the types on the way:

```bash
npm install github:aljorhythm/ask-us     # needs access to this repository while it's private
```

```text
ask-us           askUs             the app's client
ask-us/proxy     askUsProxy        a route that passes a person's calls on
ask-us/mcp       feedbackTools     the two tools, for the MCP server the app has
                 supportTools      four tools for a human on support, on the same MCP server
                 askUsMcp          an MCP server with only those, for an app that has none
ask-us/server    createAskUs       ask-us itself, inside the app or beside it
ask-us/dev       devAskUs          an ask-us in memory, to try it in the app: with made-up data only
```

To run it inside the app, on the app's own database:

```ts
const makers = createAskUs({ database: process.env.DATABASE_URL });
const feedback = askUs(makers);                   // askUsProxy and askUsMcp take { ...makers, reporter } too
```

To try the whole loop in the app before that, with [PGlite](https://pglite.dev) installed:

```ts
const dev = await devAskUs(new PGlite(), { at: "/ask-us-support" });
const feedback = askUs(dev);                      // for the tools and the app's own code
// and serve dev.page(request) at /ask-us-support: that page says how to answer, as an agent or as a human
```

That page gives anyone who opens it a way in as support, so it belongs in a preview, and never where people's own words are kept.

A new name is added to `exports` in `package.json`. `test/package.test.ts` installs the package as an app would, and uses each.

## Testing

- `ask-us-check` runs lint, the typecheck and the tests. CI runs the same, on a real Postgres.
- **The tests run on PGlite,** Postgres in memory, so there is nothing to start. PGlite has one connection, so what happens
  between two is tested only on a real one: set `TEST_DATABASE_URL` to a server the tests may make databases on.
- `ask-us-watch` runs the tests again on every save.
- `ask-us-examples` writes [docs/examples](docs/examples/README.md) again, when an answer changed on purpose. Read the diff.
- Which test to write, and how: the [ask-us-tdd](skills/ask-us-tdd/SKILL.md) skill.

## Types

ESLint bans type assertions and unsafe `any`. What comes from outside (a request, a row, the environment) is parsed where
it comes in, and typed from there on.

## Words

Use the design's words, in code and tests: thread, entry, log, actor, reporter, support, view, waiting on, shows,
approval. There are no tickets, no statuses, and nothing is ever closed.

## Pull requests

One concern for each PR, in one commit, rebased on `main`. The
[template](.github/pull_request_template.md) asks for the problem, the sequence and the evidence.
