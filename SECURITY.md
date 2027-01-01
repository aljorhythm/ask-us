# Reporting a security problem

**Please don't open an issue, a pull request or a discussion for it:** those are public. Report it in private instead, with
[GitHub's form](https://github.com/aljorhythm/ask-us/security/advisories/new). Only the maintainer sees it.

Say what someone could do with it, the steps that show it, and the version or commit. A guess is welcome: you don't need a working attack.

One person looks after ask-us, so there's no promised time. You'll get an answer, and credit in the advisory if you want it.

## What matters most here

- **Seeing what isn't yours:** someone using an app reads another person's thread, or a note meant for support only.
- **Passing as someone else:** writing as another person, as support, or as a human when it's an agent.
- **Getting past approval:** an agent's answer that should wait for a human goes out.
- **Getting at keys, or at the app's own data,** through ask-us.

What people write is untrusted, and an agent on support reads it. A message that talks an agent into something is worth reporting when ask-us
let it do more than that agent was allowed to.

## Which versions get fixes

The latest one only. Until the first release on npm, that's `main`.

## Trying things out

Use a copy of your own: [`ask-us-dev`](development.md#trying-it) starts one that forgets everything when it stops. Please don't test on our hosted copy, or
on someone's app.
