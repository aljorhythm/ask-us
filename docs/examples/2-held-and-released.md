# An answer is held, and a human lets it through

The app's check stops an agent's promise. Sam stands by it.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## Mina asks

```yaml
Mina: POST /ask-us/threads
  id: e1
  text: "Can I get my data into a spreadsheet?"

answer: 201
  thread:
    id: t1
    reporter: Mina (reporter)
    news: false
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "Can I get my data into a spreadsheet?"
        to: [support]
```

**Next in t1:** support

## The agent asks Mina something, and promises a day: it's held, for Sam

```yaml
helper: POST /threads/t1/log
  id: e2
  after: e1
  text: "It will be there by Friday. Which format do you need?"
  view: [reporter, agent support, human support]
  to: [reporter]

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: helper (agent support)
    text: "It will be there by Friday. Which format do you need?"
    view: [agent support, human support]
    to: [reporter]
    expectedActors: [human support]
    gate:
      passed: false
      why: promises a day
```

**Next in t1:** human support

## It tells Sam why

```yaml
helper: POST /threads/t1/log
  id: e3
  text: "Sam: is Friday right?"

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: helper (agent support)
    text: "Sam: is Friday right?"
    view: [agent support, human support]
    expectedActors: [human support]
```

**Next in t1:** human support

## Mina sees nothing of it

```yaml
Mina: GET /ask-us/threads/t1

answer: 200
  thread:
    id: t1
    reporter: Mina (reporter)
    news: false
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "Can I get my data into a spreadsheet?"
        to: [support]
```

## Sam reads it, with what is held

```yaml
Sam: GET /threads/t1

answer: 200
  thread:
    id: t1
    reporter: Mina (reporter)
    expectedActors: [human support]
    held:
      - id: e2
        at: 10:01
        actor: helper (agent support)
        text: "It will be there by Friday. Which format do you need?"
        view: [agent support, human support]
        to: [reporter]
        expectedActors: [human support]
        gate:
          passed: false
          why: promises a day
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "Can I get my data into a spreadsheet?"
        view: [reporter, agent support, human support]
        expectedActors: [agent support, human support]
      - id: e2
        at: 10:01
        actor: helper (agent support)
        text: "It will be there by Friday. Which format do you need?"
        view: [agent support, human support]
        to: [reporter]
        expectedActors: [human support]
        gate:
          passed: false
          why: promises a day
      - id: e3
        at: 10:02
        actor: helper (agent support)
        text: "Sam: is Friday right?"
        view: [agent support, human support]
        expectedActors: [human support]
```

## And lets it through, as it is. Now Mina is expected, as the agent wanted

```yaml
Sam: POST /threads/t1/log
  id: e4
  after: e3
  release: e2

answer: 201
  entry:
    id: e4
    at: 10:03
    actor: Sam (human support)
    view: [agent support, human support]
    expectedActors: [reporter]
    release: e2
    released:
      actor: helper (agent support)
      text: "It will be there by Friday. Which format do you need?"
```

**Next in t1:** reporter

## It's Mina's news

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
        text: "Can I get my data into a spreadsheet?"
        to: [support]
      - id: e2
        at: 10:03
        actor: helper (agent support)
        text: "It will be there by Friday. Which format do you need?"
```

## And Mina answers

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e5
  text: "CSV, please."

answer: 201
  entry:
    id: e5
    at: 10:04
    actor: Mina (reporter)
    text: "CSV, please."
    to: [support]
  since:
    - id: e2
      at: 10:03
      actor: helper (agent support)
      text: "It will be there by Friday. Which format do you need?"
```

**Next in t1:** support

## What each of them sees of t1

Mina:

```text
10:00  Mina    "Can I get my data into a spreadsheet?"
10:03  helper  "It will be there by Friday. Which format do you need?"
10:04  Mina    "CSV, please."
```

Sam:

```text
10:00  Mina    "Can I get my data into a spreadsheet?"
10:01  helper  "It will be there by Friday. Which format do you need?"  (held: promises a day; let through 10:03)
10:02  helper  "Sam: is Friday right?"
10:03  Sam     (lets e2 through)
10:04  Mina    "CSV, please."
```
