---
'@dxos/client-services': patch
---

A space whose feed length request to EDGE went unanswered now asks again with backoff instead of never syncing its control feed, which left a newly joined member stuck before the space became ready when it connected to EDGE just before its account was bound.
