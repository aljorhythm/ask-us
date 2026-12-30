# An answer needs approval, and a human writes their own

Sam doesn't stand by it. The old one can't go out any more.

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

## The agent promises a day, so it needs approval

```yaml
helper: POST /threads/t1/log
  id: e2
  after: e1
  text: "It will be there by Friday."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: helper (agent support)
    text: "It will be there by Friday."
    view: [agent support, human support]
    waitingOn: [human]
    approval:
      neededFrom: human
      why: promises a day
```

**Waiting on, in t1:** human

## Sam answers instead

```yaml
Sam: POST /threads/t1/log
  id: e3
  after: e2
  text: "Not today, and I have no date for it."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: Sam (human support)
    text: "Not today, and I have no date for it."
    view: [reporter, agent support, human support]
    waitingOn: []
```

**Waiting on, in t1:** nobody

## Later, Sam approves the old one by accident

```yaml
Sam: POST /threads/t1/log
  id: e4
  after: e3
  approve: e2

answer: 400
  error:
    code: invalid
    message: "The reporter was answered since this was written. Read the thread, and write your own if there is more to say."
```

## What each of them sees of t1

Mina:

```text
10:00  Mina    "Can I get my data into a spreadsheet?"
10:02  Sam     "Not today, and I have no date for it."
```

Sam:

```text
10:00  Mina    "Can I get my data into a spreadsheet?"
10:01  helper  "It will be there by Friday."  (needs approval: promises a day)
10:02  Sam     "Not today, and I have no date for it."
```
