---
status: next
owner: a GitHub OAuth App, a Railway token, and the three secrets in Doppler (docs/deploy.md, "What only the owner can do")
---

# ask-us uses ask-us

Its own app is there: on your computer with `ask-us-app`, and hosted ([deploying it](../docs/deploy.md)). An agent that adds ask-us to an app
reads the docs there and says what's missing, and its makers answer from their own agent.

The first hosted copy is for ask-us itself: whoever uses it says there what is missing or broken in it, and an agent on support
has this code at hand. No other app uses ask-us until that has shown it's ok, enough, and makes sense.

What's left:

- **Production has never run.** Once the owner has done their part, `ask-us-secrets-check` says ok four times. Then run the last `main` workflow again
  (`gh run rerun <id>`), check that `/health` there has its commit, and sign in with GitHub, which only tests have done so far. The preview's
  sign-in doesn't use GitHub.
- **Before it's open to everyone** (`ASK_US_PEOPLE` is `anyone`): what the personas find ([a skill for that](explore-both-sides.md)),
  [limiting one person](limits.md), a privacy page, deleting what someone wrote when they ask, and the repository being public, since the app
  serves its docs.
- **An agent whose sign-in goes back to a site other than Claude's** is refused. Add its address to `hostedClients` in
  [app/sign-in.ts](../app/sign-in.ts) when someone needs it.
