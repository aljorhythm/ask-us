# An answer needs approval, and a human approves it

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

**Waiting on, in t1:** support

## The agent asks Mina something, and promises a day: it needs a human's approval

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
    waitingOn: [human]
    approval:
      neededFrom: human
      why: promises a day
```

**Waiting on, in t1:** human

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
    waitingOn: [human]
```

**Waiting on, in t1:** human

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

## Sam reads it, with what needs approval

```yaml
Sam: GET /threads/t1

answer: 200
  thread:
    id: t1
    reporter: Mina (reporter)
    waitingOn: [human]
    needsApproval:
      - id: e2
        at: 10:01
        actor: helper (agent support)
        text: "It will be there by Friday. Which format do you need?"
        view: [agent support, human support]
        to: [reporter]
        waitingOn: [human]
        approval:
          neededFrom: human
          why: promises a day
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "Can I get my data into a spreadsheet?"
        view: [reporter, agent support, human support]
        to: [support]
        waitingOn: [support]
      - id: e2
        at: 10:01
        actor: helper (agent support)
        text: "It will be there by Friday. Which format do you need?"
        view: [agent support, human support]
        to: [reporter]
        waitingOn: [human]
        approval:
          neededFrom: human
          why: promises a day
      - id: e3
        at: 10:02
        actor: helper (agent support)
        text: "Sam: is Friday right?"
        view: [agent support, human support]
        waitingOn: [human]
```

## And approves it, as it is. Now it waits on Mina, as the agent wanted

```yaml
Sam: POST /threads/t1/log
  id: e4
  after: e3
  approve: e2

answer: 201
  entry:
    id: e4
    at: 10:03
    actor: Sam (human support)
    view: [agent support, human support]
    waitingOn: [reporter]
    approves:
      id: e2
      actor: helper (agent support)
      text: "It will be there by Friday. Which format do you need?"
```

**Waiting on, in t1:** reporter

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
    to: [helper]
  since:
    - id: e2
      at: 10:03
      actor: helper (agent support)
      text: "It will be there by Friday. Which format do you need?"
```

**Waiting on, in t1:** helper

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
10:01  helper  "It will be there by Friday. Which format do you need?"  (needs approval: promises a day; approved by Sam 10:03)
10:02  helper  "Sam: is Friday right?"
10:03  Sam     (approves e2)
10:04  Mina    "CSV, please."
```
