---
'@dxos/plugin-onboarding': patch
---

A test-email sign-up on the welcome screen binds the new identity to its account as soon as the identity exists, keeps the welcome open until the hub admits it, and retries on the next start if the page went away first, so the identity no longer ends up without an account.
