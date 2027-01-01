# Two sessions of one agent

They share the agent's key, and each says which it is, so they don't do the same work.

*Written by `test/examples.test.ts` from what ask-us really answers. [How to read it](README.md).*

## Mina asks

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

**Waiting on, in t1:** support

## One session takes the thread that has waited longest

```yaml
helper, session one: POST /threads/next

answer: 200
  thread:
    id: t1
    reporter: Mina (reporter)
    waitingOn: [support]
    needsApproval: []
    taken:
      by: helper
      session: one
      until: 10:01
    log:
      - id: e1
        at: 10:00
        actor: Mina (reporter)
        text: "My chart is empty."
        view: [reporter, agent support, human support]
        to: [support]
        waitingOn: [support]
```

**Waiting on, in t1:** support

## The other finds nothing that isn't taken

```yaml
helper, session two: POST /threads/next

answer: 200
  thread: null
```

**Waiting on, in t1:** support

## And can't write in it meanwhile

```yaml
helper, session two: POST /threads/t1/log
  id: e2
  after: e1
  text: "Which chart?"
  view: [reporter, agent support, human support]

answer: 409
  error:
    code: taken
    message: "helper is working on this thread in another session, until 10:01 at least. Take another: POST /threads/next."
    retryAt: 10:01
```

## The first one answers, which lets go of it

```yaml
helper, session one: POST /threads/t1/log
  id: e3
  after: e1
  text: "Our bug, sorry. It's fixed."
  view: [reporter, agent support, human support]

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: helper (agent support)
    text: "Our bug, sorry. It's fixed."
    view: [reporter, agent support, human support]
    waitingOn: []
```

**Waiting on, in t1:** nobody

## Mina sees that helper answered, and nothing of sessions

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
      - id: e3
        at: 10:02
        actor: helper (agent support)
        text: "Our bug, sorry. It's fixed."
```
