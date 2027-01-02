---
status: next
---

# The first release

Why each step is so, and what was decided: [the release plan](../docs/release-plan.md). `0.1.0` is on npm since 2027-01-01. What's left, in this order:

1. **It's used for real:** [ask-us by its own users](dogfood.md), then one app.
2. **The second version goes out by its tag:** [the steps](../development.md#releasing), with the two settings on npm that are for the first time only.
3. **People are told,** in the plan's order.

**Left as it is:** the comments in `scripts/doppler.mts` and `scripts/post-merge.mts` use a public app's name as their example. They're copies, checked
against one shared original, so changing them means changing every copy. It goes when the original next changes.
