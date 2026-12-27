---
# multiple-changesets: a bug fix in `@dxos/compute` that affects every budgeted script, not only meetings
'@dxos/compute': patch
---

Pass every argument to a service called under a budget, so a model resolved with `thinking: false` or a pinned provider keeps that option.
