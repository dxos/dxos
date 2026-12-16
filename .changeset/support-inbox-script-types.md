---
'@dxos/plugin-script': patch
---

The support inbox example script declares the types its stages create (`Organization`, `Person`, `Task`), so it runs on EDGE, where a function's database registers only the types its operation declares.
