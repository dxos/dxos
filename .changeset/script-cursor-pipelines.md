---
'@dxos/pipeline': minor
'@dxos/plugin-script': minor
---

Pipeline scripts read the items past their routine's Cursor and advance it after each page, so a run that fails keeps the pages it finished and the next run resumes there; scripts can import `@dxos/link` and `effect/Cause`, and `Source.feed` is deprecated in favour of the `Cursor.advance` sink.
