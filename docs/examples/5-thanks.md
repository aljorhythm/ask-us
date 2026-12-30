# A thank you that needs no reply

Mina's agent doesn't say that nothing more is needed, so support is called, and says it.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## Mina asks

```yaml
Mina: POST /ask-us/threads
  id: e1
  text: "Where is the export?"

answer: 201
  thread:
    id: t1
    reporter: Mina (reporter)
    news: false
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "Where is the export?"
        to: [support]
```

**Next in t1:** support

## Sam answers

```yaml
Sam: POST /threads/t1/log
  id: e2
  after: e1
  text: "Under Settings."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: Sam (human support)
    text: "Under Settings."
    view: [reporter, agent support, human support]
    expectedActors: []
    gate:
      passed: true
```

**Next in t1:** nobody

## She says thanks, and not who should act

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e3
  text: "Found it, thanks!"

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: Mina (reporter)
    text: "Found it, thanks!"
    to: [support]
  since:
    - id: e2
      at: 10:01
      actor: Sam (human support)
      text: "Under Settings."
```

**Next in t1:** support

## The agent sees nothing is owed

```yaml
helper: POST /threads/t1/log
  id: e4
  after: e3
  to: []

answer: 201
  entry:
    id: e4
    at: 10:03
    actor: helper (agent support)
    view: [agent support, human support]
    to: []
    expectedActors: []
```

**Next in t1:** nobody

## She can always ask again

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e5
  text: "Does it have my notes too?"

answer: 201
  entry:
    id: e5
    at: 10:04
    actor: Mina (reporter)
    text: "Does it have my notes too?"
    to: [support]
  since: []
```

**Next in t1:** support

## What each of them sees of t1

Mina:

```text
10:00  Mina    "Where is the export?"
10:01  Sam     "Under Settings."
10:02  Mina    "Found it, thanks!"
10:04  Mina    "Does it have my notes too?"
```

Sam:

```text
10:00  Mina    "Where is the export?"
10:01  Sam     "Under Settings."
10:02  Mina    "Found it, thanks!"
10:03  helper  
10:04  Mina    "Does it have my notes too?"
```
