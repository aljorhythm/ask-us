# The release plan: licence, publishing, telling people

How ask-us gets to be something a stranger adds to their app. The steps left are in
[todo/first-release.md](../todo/first-release.md). The repository is public, and the first version is on npm.

## What it's for

- **Apps use it, and their makers hear what was missing.** That is the goal. Stars and downloads only hint at it.
- **It stays cheap to look after.** One person maintains it, with agents.
- **It is used for real before strangers are told about it.** Being public, or on npm, isn't telling anyone.

## Free, or a hosted version to sell

| | What it gives | What it costs |
| --- | --- | --- |
| **A free library** | Simple to adopt, and nothing to run for others | No income from it |
| A free library, with a hosted version to sell | Income, and a way in for apps that can't host it | Other people's users' words to keep safe, billing, being on call |
| A hosted product only | The most control | What sets ask-us apart: that it lives in the app, on the app's own database |

**Decided, 2027-01-01: a free library.** Asked whether it would stay free or a hosted version might be sold later, the owner said:
"Yes free". Our own hosted copy is for feedback on ask-us itself, not a service for other apps.

## Licence

| | For whoever adds it | For us |
| --- | --- | --- |
| **MIT** | Use it anywhere, closed products too. Nothing to ask a lawyer | Anyone may sell it, hosted or not |
| Apache-2.0 | The same, and a patent grant in writing | A longer text, for a risk nobody has raised |
| AGPL-3.0 | Many companies don't allow it, and ask-us runs inside their server | Stops a closed hosted copy, which we don't plan to compete with |

**MIT stays.** AGPL protects a hosted business, and there won't be one. What the package installs is MIT, ISC or Apache-2.0, so nothing
in it conflicts. What's released under MIT stays so: a later change of licence would only cover later versions.

A contribution comes in under the same licence. No agreement to sign.

## Making the repository public

**This repository is public since 2027-01-01,** with its history, before the trial and not after it. The library is published and our own app is deployed from the
same one. The owner, on 2027-01-01: "I think it needs to be public", and "We publish the library and deploy the app from the same repo".

Everyone can read the code, its history, its pull requests, and the logs of past workflow runs. Checked that day:

- **No secret** in the history, pull requests' commits included, or in the logs of 106 runs (gitleaks). Its two hits are the made-up password
  that `ask-us-dev` prints.
- **The author's email address** is on some commits. It's already on the owner's public repositories.
- **Apps are named** in the first commit, and one in comments of two shared scripts. One tool is named in a pull request.
- **The deploy's secret** is only for `main`, so a pull request from a stranger can't reach it.

| | What it gives | What it costs |
| --- | --- | --- |
| **As it is** | Nothing to set up again, and the whole story | The first commit's names are public for good |
| Rewrite the history first | They're gone from `main` | GitHub keeps old commits reachable through their pull requests, so they may still get out |
| A new repository | None of it gets out | The history and pull requests stay behind, and the deploy is set up again |

**Decided: as it is,** with a yes from the owner to those names being seen. They say little: which app ask-us began with, and what two others
keep their data in.

Since then a stranger's pull request needs the owner's yes before its checks run, GitHub looks for secrets in every push, and a security hole can be
reported in private.

## Publishing to npm

- **The name is `ask-us`.** Nobody had it on 2027-01-01. It's made of common words, so it's hard to search for: every title and description
  says what it does next to it.
- **The first version is `0.1.0`.** Before `1.0.0`, a minor version may break something, and its notes say what
  ([which number](../development.md#releasing)). `0.1.1` breaks something too: the owner chose
  that number, a day after `0.1.0`.
- **The first publish is by hand,** by the owner, with two-factor sign-in, since a package's settings are where a workflow is allowed in.
- **It's published before an app uses it for real,** and not after: an app then installs a version by its number, where it had to keep a copy of the package
  in its own repository. The owner, on 2027-01-01: "we have to prioritise npm publish".
- **After that, a workflow publishes,** with npm's [trusted publishing](https://docs.npmjs.com/trusted-publishers): no token to keep or leak. It needs npm
  11.5.1 and `repository.url` in `package.json` to match the repository exactly. Then the package is set to refuse tokens.
  It's allowed in on the day of the second release: npm drops a permission that publishes nothing within two days. It publishes at once,
  and doesn't wait for a second yes on npm: the tag is the yes.
- **Provenance comes with it,** the proof of which commit a package was built from, but only from a public repository. So the repository goes public first.
- **A release is a version tag,** which the owner asks for ([how](../development.md#releasing)). Merging alone doesn't publish: whoever installed it has to read what changed.

## Telling people

**Who it's for first:** someone who makes an app that people already use through an agent, alone or in a small team, on Node and
Postgres. They know the moment when an agent says "the app can't do that", and have nobody on support.

**What to say:** "Your users' agents can tell you what your app is missing, and bring your answer back." Then what sets it apart: the answer
comes back, a human approves what's risky, and it all stays in your own app and database.

In this order, each once the one before holds up:

1. **The README and the npm page,** which every other place leads to: that sentence, a short recording of one question going out and its answer coming
   back, and the lines of code to add.
2. **Our own copy, as the demo.** Connect an agent to it, ask how to add ask-us, and tell its makers what was unclear. Whoever tries it has
   then used it. It has to be [open to everyone](../todo/dogfood.md) first.
3. **A write-up of using it for real:** what people's agents said that we'd never have heard, and what we got wrong. Numbers and quotes only with a yes
   from whoever said it.
4. **One post each where such people are:** Show HN, and the communities around MCP. Written by the owner, in their own name, and
   on a day they can answer.
5. **The [MCP registry](https://modelcontextprotocol.io/registry/about),** for our own copy. It lists servers, and ask-us is a library for them.

**Not planned:** ads, a mailing list, a site of its own, a domain name (the owner, 2027-01-02: "no need domain name"). The README is the site until it isn't enough.

## Knowing whether it works

- **Apps that tell us they use it,** through ask-us itself. That's the number that matters, and five would be a good first half-year.
- **How far people get:** what they ask in our own copy about adding it.
- **No tracking in the package.** It sits in other people's servers, beside what their users wrote.

**If nobody has added it half a year after it's public,** it stays what it was made for: the way our own apps hear from people.

## Looking after it

- **Questions and faults come through ask-us,** or a GitHub issue. Each gets an answer, with no promised time.
- **Security problems, and which versions get fixes:** [SECURITY.md](../SECURITY.md).
