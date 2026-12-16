---
'@dxos/plugin-onboarding': patch
---

A test-email sign-up on the welcome screen binds the new identity to its account as soon as the identity exists and keeps the welcome open until the hub admits it. If the page goes away first, the next start retries the bind, with backoff, before it creates the agent. The held sign-up names its hub and identity, so it never binds an identity that arrives another way.
