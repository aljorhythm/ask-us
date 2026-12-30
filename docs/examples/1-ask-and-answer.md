# Mina asks, and gets an answer

The whole way round, with nothing in between.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## Mina's agent starts a thread

```yaml
Mina: POST /ask-us/threads
  id: e1
  text: "My chart is empty, but I logged all week."
  refs:
    - kind: page
      ref: "https://app.example/charts/42"

answer: 201
  thread:
    id: t1
    reporter: Mina (reporter)
    news: false
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "My chart is empty, but I logged all week."
        refs:
          - kind: page
            ref: "https://app.example/charts/42"
        to: [support]
```

**Waiting on, in t1:** support

## She remembers something

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e2
  text: "It started on Monday."

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: Mina (reporter)
    text: "It started on Monday."
    to: [support]
  since: []
```

**Waiting on, in t1:** support

## The agent on support reads it

```yaml
helper: GET /threads/t1

answer: 200
  thread:
    id: t1
    reporter: Mina (reporter)
    waitingOn: [support]
    needsApproval: []
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "My chart is empty, but I logged all week."
        refs:
          - kind: page
            ref: "https://app.example/charts/42"
        view: [reporter, agent support, human support]
        to: [support]
        waitingOn: [support]
      - id: e2
        at: 10:01
        actor: Mina (reporter)
        text: "It started on Monday."
        view: [reporter, agent support, human support]
        to: [support]
        waitingOn: [support]
```

## And answers. The check passes, so it goes out

```yaml
helper: POST /threads/t1/log
  id: e3
  after: e2
  text: "Our bug, sorry: a skipped day makes the chart draw nothing."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: helper (agent support)
    text: "Our bug, sorry: a skipped day makes the chart draw nothing."
    view: [reporter, agent support, human support]
    waitingOn: []
```

**Waiting on, in t1:** nobody

## Mina's agent looks for news

```yaml
Mina: GET /ask-us/threads?news=true

answer: 200
  threads:
    - id: t1
      reporter: Mina (reporter)
      news: true
      messages: 3
      first:
        id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "My chart is empty, but I logged all week."
        refs:
          - kind: page
            ref: "https://app.example/charts/42"
        to: [support]
      last:
        id: e3
        at: 10:02
        actor: helper (agent support)
        text: "Our bug, sorry: a skipped day makes the chart draw nothing."
  more: false
```

## She needs nothing more

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e4
  text: "Thanks!"
  to: []

answer: 201
  entry:
    id: e4
    at: 10:03
    actor: Mina (reporter)
    text: "Thanks!"
    to: []
  since:
    - id: e3
      at: 10:02
      actor: helper (agent support)
      text: "Our bug, sorry: a skipped day makes the chart draw nothing."
```

**Waiting on, in t1:** nobody

## It's no longer news

```yaml
Mina: GET /ask-us/threads?news=true

answer: 200
  threads: []
  more: false
```

## What each of them sees of t1

Mina:

```text
10:00  Mina    "My chart is empty, but I logged all week."
10:01  Mina    "It started on Monday."
10:02  helper  "Our bug, sorry: a skipped day makes the chart draw nothing."
10:03  Mina    "Thanks!"
```

Sam:

```text
10:00  Mina    "My chart is empty, but I logged all week."
10:01  Mina    "It started on Monday."
10:02  helper  "Our bug, sorry: a skipped day makes the chart draw nothing."
10:03  Mina    "Thanks!"
```
