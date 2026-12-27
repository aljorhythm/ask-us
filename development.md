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
test/                 one test file for each file in src/
docs/design.md        how it works: the model, the API, storage
docs/adr/             decisions, and why
todo/                 one file for each work item
skills/ask-us-tdd     how to test here
scripts/*.mts         copied from aljorhythm/devtools' shared/ as they are: never edit the copies
```

## Testing

- `ask-us-check` runs lint, the typecheck and the tests. CI runs the same.
- `ask-us-watch` runs the tests again on every save.
- Which test to write, and how: the [ask-us-tdd](skills/ask-us-tdd/SKILL.md) skill.

## Types

ESLint bans type assertions and unsafe `any`. What comes from outside (a request, a row, the environment) is parsed where
it comes in, and typed from there on.

## Words

Use the design's words, in code and tests: thread, entry, log, actor, reporter, support, view, next, shows, gate, release.
There are no tickets, no statuses, and nothing is ever closed.

## Pull requests

One concern for each PR, in one commit, rebased on `main`. The
[template](.github/pull_request_template.md) asks for the problem, the sequence and the evidence.
