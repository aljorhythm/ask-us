---
status: now
owner: Do the first npm publish
---

# The first release

Why each step is so, and what was decided: [the release plan](../docs/release-plan.md). `package.json` and the docs are ready for `0.1.0`. In this order:

1. **The owner publishes `0.1.0` by hand,** from `main`. The docs say `npm install ask-us` from the merge on, so publish right after it:

   ```bash
   git clone https://github.com/aljorhythm/ask-us.git ask-us-release && cd ask-us-release
   npm ci                      # installs, and builds the package
   npm login                   # opens the browser
   npm publish --dry-run       # what would go out: ask-us@0.1.0, with only dist, the README, the licence and package.json
   npm publish                 # asks for the second factor
   git tag v0.1.0 && git push origin v0.1.0
   ```

2. **It's used for real:** [ask-us by its own users](dogfood.md), then one app.
3. **A workflow publishes from a version tag** from the second version on, and the package refuses tokens.
4. **People are told,** in the plan's order.

**Left as it is:** the comments in `scripts/doppler.mts` and `scripts/post-merge.mts` use a public app's name as their example. They're copies, checked
against one shared original, so changing them means changing every copy. It goes when the original next changes.
