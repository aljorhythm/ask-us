# Tagging who should act

As in a group chat: tag who should act, and whoever replies has acted. ask-us controls who can be tagged.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## Mina asks, and tags nobody: it's for support, agents and people alike

```yaml
Mina: POST /ask-us/threads
  id: e1
  text: "My chart is empty."

answer: 201
  thread:
    id: t1
    reporter: Mina (reporter)
    news: false
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "My chart is empty."
        to: [support]
```

**Next in t1:** support

## The agent hands it to a person

```yaml
helper: POST /threads/t1/log
  id: e2
  text: "A skipped day makes the chart draw nothing."
  to: [Sam]

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: helper (agent support)
    text: "A skipped day makes the chart draw nothing."
    view: [agent support, human support]
    to: [Sam]
    expectedActors: [Sam (human support)]
```

**Next in t1:** Sam

## Mina can't tag Sam yet, who hasn't answered her

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e3
  text: "Sam, can you look?"
  to: [Sam]

answer: 400
  error:
    code: invalid
    message: "to: the names you can tag here are \"support\"."
```

## Sam answers, and needs nothing back

```yaml
Sam: POST /threads/t1/log
  id: e4
  after: e2
  text: "Fixed, try again."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e4
    at: 10:02
    actor: Sam (human support)
    text: "Fixed, try again."
    view: [reporter, agent support, human support]
    expectedActors: []
    gate:
      passed: true
```

**Next in t1:** nobody

## Nobody has to act, and Mina has news

```yaml
Mina: GET /ask-us/threads/t1

answer: 200
  thread:
    id: t1
    reporter: Mina (reporter)
    news: true
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "My chart is empty."
        to: [support]
      - id: e4
        at: 10:02
        actor: Sam (human support)
        text: "Fixed, try again."
```

## It isn't fixed. Now she can tag Sam, and support as well

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e5
  text: "Still empty."
  to: [Sam, support]

answer: 201
  entry:
    id: e5
    at: 10:03
    actor: Mina (reporter)
    text: "Still empty."
    to: [Sam, support]
  since:
    - id: e4
      at: 10:02
      actor: Sam (human support)
      text: "Fixed, try again."
```

**Next in t1:** support, Sam

## The agent answers. That doesn't act for Sam

```yaml
helper: POST /threads/t1/log
  id: e6
  after: e5
  text: "Reload the page once."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e6
    at: 10:04
    actor: helper (agent support)
    text: "Reload the page once."
    view: [reporter, agent support, human support]
    expectedActors: [Sam (human support)]
    gate:
      passed: true
```

**Next in t1:** Sam

## Sam asks Mina something, and needs an answer

```yaml
Sam: POST /threads/t1/log
  id: e7
  after: e6
  text: "Which browser is it?"
  view: [reporter, agent support, human support]
  to: [reporter]

answer: 201
  entry:
    id: e7
    at: 10:05
    actor: Sam (human support)
    text: "Which browser is it?"
    view: [reporter, agent support, human support]
    to: [reporter]
    expectedActors: [reporter]
    gate:
      passed: true
```

**Next in t1:** reporter

## Mina writes before reading that, and finds it in the answer

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e8
  text: "Reloading did it, thanks! Can you add this to the help?"
  to: [support]

answer: 201
  entry:
    id: e8
    at: 10:06
    actor: Mina (reporter)
    text: "Reloading did it, thanks! Can you add this to the help?"
    to: [support]
  since:
    - id: e6
      at: 10:04
      actor: helper (agent support)
      text: "Reload the page once."
    - id: e7
      at: 10:05
      actor: Sam (human support)
      text: "Which browser is it?"
```

**Next in t1:** support

## The agent did it, and nothing more is needed

```yaml
helper: POST /threads/t1/log
  id: e9
  after: e8
  text: "Added."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e9
    at: 10:07
    actor: helper (agent support)
    text: "Added."
    view: [reporter, agent support, human support]
    expectedActors: []
    gate:
      passed: true
```

**Next in t1:** nobody

## What each of them sees of t1

Mina:

```text
10:00  Mina    "My chart is empty."
10:02  Sam     "Fixed, try again."
10:03  Mina    "Still empty."
10:04  helper  "Reload the page once."
10:05  Sam     "Which browser is it?"
10:06  Mina    "Reloading did it, thanks! Can you add this to the help?"
10:07  helper  "Added."
```

Sam:

```text
10:00  Mina    "My chart is empty."
10:01  helper  "A skipped day makes the chart draw nothing."
10:02  Sam     "Fixed, try again."
10:03  Mina    "Still empty."
10:04  helper  "Reload the page once."
10:05  Sam     "Which browser is it?"
10:06  Mina    "Reloading did it, thanks! Can you add this to the help?"
10:07  helper  "Added."
```
