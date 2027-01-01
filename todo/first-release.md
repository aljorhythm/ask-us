---
status: next
owner: Do the first npm publish
---

# The first release

Why each step is so, and what was decided: [the release plan](../docs/release-plan.md). In this order:

1. **Names and a way to report a hole:** take the app's name out of the comments in `scripts/doppler.mts` and `scripts/post-merge.mts`, where they
   come from, and add `SECURITY.md`.
2. **It's used for real:** [ask-us by its own users](dogfood.md), then one app.
3. **`package.json`:** version `0.1.0`, `private` removed, and `repository`, `homepage` and `keywords` added. Look at the comparison in
   [product.md](../product.md) again.
4. **The owner publishes `0.1.0` by hand.** The package itself is ready: `npm run build` writes it, and a test installs it.
5. **A workflow publishes from a version tag** after that, and the package refuses tokens.
6. **[Adding it to an app](../docs/adding-it.md) says `npm install ask-us`,** and so does the README's status.
7. **People are told,** in the plan's order.
