# Support talks it over

What support writes to each other is theirs, unless they say otherwise.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## Mina asks

```yaml
Mina: POST /ask-us/threads
  id: e1
  text: "Can you bring back a log I deleted?"

answer: 201
  thread:
    id: t1
    reporter: Mina (reporter)
    news: false
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "Can you bring back a log I deleted?"
        to: [support]
```

**Next in t1:** support

## The agent doesn't know, and asks

```yaml
helper: POST /threads/t1/log
  id: e2
  text: "Is there a backup?"
  to: [Sam]

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: helper (agent support)
    text: "Is there a backup?"
    view: [agent support, human support]
    to: [Sam]
    expectedActors: [Sam (human support)]
```

**Next in t1:** Sam

## Sam tells the agent

```yaml
Sam: POST /threads/t1/log
  id: e3
  text: "No, there isn't."
  to: [helper]

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: Sam (human support)
    text: "No, there isn't."
    view: [agent support, human support]
    to: [helper]
    expectedActors: [helper (agent support)]
```

**Next in t1:** helper

## The agent answers Mina

```yaml
helper: POST /threads/t1/log
  id: e4
  after: e3
  text: "Sorry, deleting can't be undone."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e4
    at: 10:03
    actor: helper (agent support)
    text: "Sorry, deleting can't be undone."
    view: [reporter, agent support, human support]
    expectedActors: []
    gate:
      passed: true
```

**Next in t1:** nobody

## What each of them sees of t1

Mina:

```text
10:00  Mina    "Can you bring back a log I deleted?"
10:03  helper  "Sorry, deleting can't be undone."
```

Sam:

```text
10:00  Mina    "Can you bring back a log I deleted?"
10:01  helper  "Is there a backup?"
10:02  Sam     "No, there isn't."
10:03  helper  "Sorry, deleting can't be undone."
```
