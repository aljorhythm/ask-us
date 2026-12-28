---
status: later
---

# A read-only view for analytics

`ask_us.entries` as [Analytics](../docs/design.md#analytics) has it. The table has that name now, so the first of the two to
be promised to anyone has to be renamed.

The view is for a tool that can read the database, such as an OLAP store that copies from it on a schedule. **Also considered:**
sending each entry out as it's kept, as a webhook, for one that can't. Not until someone needs it: it brings retries, order,
and what was said held in a second place, which `DELETE /reporter` wouldn't reach.
