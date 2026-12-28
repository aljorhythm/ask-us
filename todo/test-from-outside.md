---
status: next
---

# Testing it from outside, without the source

Someone, or an agent, tests ask-us as a black box: they get an address and credentials for each side, and nothing from this
repository.

- `GET /openapi.json`, from the same schemas the requests are parsed with. It has to be enough by itself.
- `ask-us-dev` gives a handout to pass on: the address, a reporter's way in through a small stand-in app, an agent's key and a
  human's password. And a way to start over.
