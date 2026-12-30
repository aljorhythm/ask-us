# What goes wrong on Mina's side

Each answer says what to do next.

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

**Waiting on, in t1:** support

## Not sure it arrived, she sends it again: it's kept once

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

## The same id with other words

```yaml
Mina: POST /ask-us/threads
  id: e1
  text: "My chart is blank."

answer: 409
  error:
    code: id_reused
    message: "A message with this id was kept already, and this one differs, so nothing changed. If it says the same, there is nothing more to do. To say something else, or to tag someone, make a new id."
```

## A second thread

```yaml
Mina: POST /ask-us/threads
  id: e2
  text: "Dark mode?"

answer: 201
  thread:
    id: t2
    reporter: Mina (reporter)
    news: false
    log:
      - id: e2
        at: 10:01
        actor: Mina (reporter)
        text: "Dark mode?"
        to: [support]
```

**Waiting on, in t2:** support

## A message for the first thread goes to the second

```yaml
Mina: POST /ask-us/threads/t2/log
  id: e3
  text: "I skipped Wednesday."

answer: 201
  entry:
    id: e3
    at: 10:02
    actor: Mina (reporter)
    text: "I skipped Wednesday."
    to: [support]
  since: []
```

**Waiting on, in t2:** support

## Then to the first, with the same id

```yaml
Mina: POST /ask-us/threads/t1/log
  id: e3
  text: "I skipped Wednesday."

answer: 409
  error:
    code: id_reused
    message: "A message with this id was kept in another thread, t2, and not here. To say it here too, make a new id."
```

## Trying to take it back

```yaml
Mina: DELETE /ask-us/threads/t2/log/e3

answer: 404
  error:
    code: not_found
    message: "There is no such call. GET /ask-us says which there are."
```

## No id

```yaml
Mina: POST /ask-us/threads
  text: "Hi"

answer: 400
  error:
    code: invalid
    message: "id: make up a new UUID for each message"
```

## Nothing in it

```yaml
Mina: POST /ask-us/threads
  id: e4
  text: " "

answer: 400
  error:
    code: invalid
    message: "text: it's blank"
```

## References in the wrong shape

```yaml
Mina: POST /ask-us/threads
  id: e4
  text: "Hi"
  refs: ["/charts/42"]

answer: 400
  error:
    code: invalid
    message: "refs: send a list, each like {\"kind\": \"page\", \"ref\": \"https://...\"}"
```

## Not JSON

```yaml
Mina: POST /ask-us/threads
  {text: Hi}

answer: 400
  error:
    code: invalid
    message: "The body isn't JSON."
```

## Far too long

```yaml
Mina: POST /ask-us/threads
  id: e4
  text: "aaaaaaaaaaaaaaaaaaaa…" (5000 characters)

answer: 413
  error:
    code: too_long
    message: "The text is 5000 characters, and the most is 4000. Shorten it."
```

## Deciding who sees it

```yaml
Mina: POST /ask-us/threads
  id: e4
  text: "Hi"
  view: [reporter, agent support, human support]

answer: 400
  error:
    code: invalid
    message: "Unrecognized key: \"view\""
```

## Someone who isn't there

```yaml
Mina: POST /ask-us/threads
  id: e4
  text: "Hi"
  to: [bug]

answer: 400
  error:
    code: invalid
    message: "to: the names you can tag here are \"support\"."
```

## Someone else's threads

```yaml
Mina: GET /ask-us/threads?reporter=dana

answer: 400
  error:
    code: invalid
    message: "Use news=true, limit (1 to 100) and sortBy (earliestLastLog or latestLastLog)."
```

## Dana opens Mina's thread, as if it weren't there

```yaml
Dana: GET /ask-us/threads/t1

answer: 404
  error:
    code: not_found
    message: "There is no such thread."
```

## Not signed in, or with the wrong password

```yaml
Mina, signed out: GET /ask-us/threads

answer: 401
  error:
    code: unknown_caller
    message: "Sign in to the app, or check the sign-in you sent."
```
