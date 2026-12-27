---
'@dxos/network-manager': patch
---

A request for ICE servers that gets no answer is aborted after 5 seconds, so the next connection can ask again. Chromium holds every later request to a URL behind one that is still open, so one hung request used to block them all and make invitations time out.
