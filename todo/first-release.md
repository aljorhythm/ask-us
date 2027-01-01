---
status: next
owner: Do the first npm publish
---

# The first release

Why each step is so, and what was decided: [the release plan](../docs/release-plan.md). In this order:

1. **It's used for real:** [ask-us by its own users](dogfood.md), then one app.
2. **`package.json`:** version `0.1.0`, `private` removed, and `repository`, `homepage` and `keywords` added. Look at the comparison in
   [product.md](../product.md) again.
3. **The owner publishes `0.1.0` by hand.** The package itself is ready: `npm run build` writes it, and a test installs it.
4. **A workflow publishes from a version tag** after that, and the package refuses tokens.
5. **[Adding it to an app](../docs/adding-it.md) says `npm install ask-us`,** and so does the README's status.
6. **People are told,** in the plan's order.

**Left as it is:** the comments in `scripts/doppler.mts` and `scripts/post-merge.mts` use a public app's name as their example. They're copies, checked
against one shared original, so changing them means changing every copy. It goes when the original next changes.
