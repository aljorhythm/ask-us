# Developing ask-us

## Setup

```bash
source commands.sh
ask-us-install     # dependencies, agent skills, git hooks
```

Node is pinned in `.nvmrc` and runs the TypeScript as it is: no build but for the page in `web/`, so imports name the `.ts` file. No secrets are
needed.

## Layout

```text
src/actor.ts          who someone is, and the matchers behind view, next and shows
src/entry.ts          an entry: what may be sent, what is kept, and what each reader is sent back
src/expected.ts       who a thread waits on after an entry
src/check.ts          asks the app's check about an agent's answer, and holds when in doubt
src/store.ts          threads and their logs: starting, adding, reading, listing, deleting
src/setting.ts         what the environment and an app's code set, parsed when it starts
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
test/                 the tests: those in page/ are of the page, in a stand-in for a browser
docs/design.md        how it works: the model, the API, storage
docs/examples/        whole conversations, written by test/examples.test.ts
app/                  ask-us's own app: app.ts is what it serves, home.ts its home page, web.ts serves the page at /app and what it asks for, sign-in.ts OAuth for agents and signing in with a browser, hosted.ts and start.ts run it
web/                  the page at /app where support reads the threads, in React: inbox.tsx is what it shows (docs/adr/0003)
.railway/, Dockerfile where it's hosted: docs/deploy.md
docs/adr/             decisions, and why
todo/                 one file for each work item
skills/ask-us-tdd     how to test here
scripts/*.mts         copied from aljorhythm/devtools' shared/ as they are: never edit the copies. Only release.mts is ours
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

`ask-us-app` runs [ask-us's own app](app/app.ts) on this computer, with ask-us inside it: an MCP server with these docs, where you tell ask-us's
makers what is missing, and answer as one of them. What is said is kept in `data/`, which isn't committed. [Hosted](docs/deploy.md), it signs people in with GitHub.

On a database of your own:

```bash
export DATABASE_URL=postgres://localhost/ask_us
node src/cli.ts add app                                      # prints its key, once
node src/cli.ts add human sam --shows support,reporter       # asks for a password
node src/cli.ts start
```

## Using it in an app

[Adding ask-us to an app](docs/adding-it.md) has every import and what to write. It's what an agent that sets it up is given, so keep it
short and complete.

A new name is added to `exports` in `package.json`. `test/package.test.ts` installs the package as an app would, and uses each.

## Testing

- `ask-us-check` runs lint, the typecheck and the tests. CI runs the same, on a real Postgres.
- **The tests run on PGlite,** Postgres in memory, so there is nothing to start. PGlite has one connection, so what happens
  between two is tested only on a real one: set `TEST_DATABASE_URL` to a server the tests may make databases on.
- `ask-us-watch` runs the tests again on every save.
- `ask-us-examples` writes [docs/examples](docs/examples/README.md) again, when an answer changed on purpose. Read the diff.
- Which test to write, and how: the [ask-us-tdd](skills/ask-us-tdd/SKILL.md) skill.

## Types

ESLint bans type assertions and unsafe `any`. Parse, don't validate: what comes from outside (a request, a row, the
environment, and what an app passes in, since JavaScript has no types) is parsed where it comes in, into a type that only
parsing makes, such as `Known` in `src/reach.ts`. What is inside takes that type, and never checks again.

## Words

Use [the words as they're defined](docs/words.md), in code and tests, and add a new one there first: thread, entry, log, actor, reporter, support, view, waiting on, shows,
approval. There are no tickets, no statuses, and nothing is ever closed.

## Pull requests

One concern for each PR, in one commit, rebased on `main`. The
[template](.github/pull_request_template.md) asks for the problem, the sequence and the evidence.

## Releasing

Merging never publishes. A version tag does, and the owner asks for it.

**Which number,** before `1.0.0`. An app that asks for `^0.1.1` gets `0.1.2` by itself, and never `0.2.0`. So ask one thing: does code written for the last
version still work as it is?

| It | Number | Such as |
| --- | --- | --- |
| still works: a fix, or something new beside it | the last one, `0.1.1` to `0.1.2` | the page for support |
| has to change | the middle one, `0.1.2` to `0.2.0` | a field that every message now needs |

To see which, compare what an app uses with the last version: `git diff v0.1.1 origin/main -- test/package.test.ts package.json`. If that only gained things, nothing
breaks. `1.0.0` is the owner's to call.

1. **A pull request** with the new number, such as `npm version 0.1.2 --no-git-tag-version`, and that version's part in [CHANGELOG.md](CHANGELOG.md): what
   changed, and first what breaks and what to do about it.
2. **The tag,** on `main` once that is merged and its checks passed: `git tag v0.1.2 origin/main && git push origin v0.1.2`.
3. **[The workflow](.github/workflows/publish.yml)** checks that the tag is on `main` and agrees with the package and the notes, runs all the checks, publishes to
   npm, and makes the release on GitHub. If it fails halfway, run it again: it does only what's left. A published number can't be used again.

**On npm,** the package lets in only this workflow, under "Trusted publishing", and refuses tokens. Both were set on 2027-01-02. Renaming `publish.yml` or the
repository means setting the first one again, on the day of a release: npm drops a permission that publishes nothing within two days.
