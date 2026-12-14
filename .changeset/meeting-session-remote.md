---
'@dxos/plugin-meeting': patch
---

A meeting's agent session is marked as running on EDGE when its participant process runs there, so opening the session in Composer reaches that agent instead of starting a second one locally. An existing session with no flag is updated the next time the agent is addressed.
