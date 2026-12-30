# What goes wrong on support's side

Nobody answers over something they haven't read, or lets the wrong thing out.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## A thread to begin with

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

## Mina adds to it, while Sam is writing

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e2
  text: "Never mind, it's back."

answer: 201
  entry:
    id: e2
    at: 10:01
    actor: Mina (reporter)
    text: "Never mind, it's back."
    to: [support]
  since: []
```

**Next in t1:** support

## Sam answers what was there before

```yaml
Sam: POST /threads/t1/log
  id: e3
  after: e1
  text: "Which chart?"
  view: [reporter, agent support, human support]

answer: 409
  error:
    code: newer_entry
    message: "Something was added since that entry. Read the thread, then write."
```

## Without saying what was read

```yaml
Sam: POST /threads/t1/log
  id: e3
  text: "Which chart?"
  view: [reporter, agent support, human support]

answer: 400
  error:
    code: invalid
    message: "This needs `after`: the id of the last entry you read."
```

## An agent's answer is held

```yaml
helper: POST /threads/t1/log
  id: e3
  after: e2
  text: "It won't happen after Friday."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: helper (agent support)
    text: "It won't happen after Friday."
    view: [agent support, human support]
    expectedActors: [human support]
    gate:
      passed: false
      why: promises a day
```

**Next in t1:** human support

## It tries to let it through itself

```yaml
helper: POST /threads/t1/log
  id: e4
  after: e3
  release: e3

answer: 403
  error:
    code: not_allowed
    message: "Only a human who may answer the reporter can release an answer."
```

## Or to reword it

```yaml
helper: POST /threads/t1/log
  id: e4
  after: e3
  text: "It won't happen again."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e4
    at: 10:03
    actor: helper (agent support)
    text: "It won't happen again."
    view: [agent support, human support]
    expectedActors: [human support]
    gate:
      passed: false
      why: an earlier answer is waiting for a human
```

**Next in t1:** human support

## Sam lets through something that isn't held

```yaml
Sam: POST /threads/t1/log
  id: e5
  after: e4
  release: e2

answer: 400
  error:
    code: invalid
    message: "`release` isn't a held entry in this thread, or it's released already."
```

## Calling Mina with something she can't see

```yaml
Sam: POST /threads/t1/log
  id: e5
  text: "Which chart?"
  to: [reporter]

answer: 403
  error:
    code: not_allowed
    message: "You can only tag someone who can view the entry."
```

## A thread that isn't there

```yaml
Sam: GET /threads/t9

answer: 404
  error:
    code: not_found
    message: "There is no such thread."
```

## The wrong password

```yaml
Sam, mistyping: GET /threads

answer: 401
  error:
    code: unknown_caller
    message: "These credentials aren't known. Send a key, or a username and password."
```

## What each of them sees of t1

Mina:

```text
10:00  Mina    "My chart is empty."
10:01  Mina    "Never mind, it's back."
```

Sam:

```text
10:00  Mina    "My chart is empty."
10:01  Mina    "Never mind, it's back."
10:02  helper  "It won't happen after Friday."  (held: promises a day)
10:03  helper  "It won't happen again."  (held: an earlier answer is waiting for a human)
```
