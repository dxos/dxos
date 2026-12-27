---
'@dxos/echo-client': patch
---

A database opened with a working set reads every document, the space root included, from its data service instead of seeding it from the working set's rows, and reports only the documents it wrote. A change another client stored is no longer hidden behind a copy the working set held.
