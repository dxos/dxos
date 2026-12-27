---
'@dxos/compute-runtime': minor
'@dxos/plugin-routine': patch
---

A feed trigger's catch-up now traces as one run, so a routine's run history, its pipeline view and the trace panel's process tree each show one run for it instead of one per batch. A routine's pipeline counts now start from its latest pass over the whole feed, so resetting it starts them over.
