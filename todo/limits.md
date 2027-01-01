---
status: later
---

# Limiting one person who abuses it

- [A human on support limits one reporter](../docs/design.md#limits-on-sending), to so many messages a day or none, and takes it off again. Nobody
  else is limited. Build it when someone does abuse it: until then an app can stop a person with `readOnly: true`.
- [Wrong passwords slow down](../docs/design.md#whos-who), for the username and for the address they come from. Until then support's API
  (`makers.handle`, or a copy of its own) shouldn't be reachable from outside. The MCP tools use no password.
