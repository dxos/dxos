# @dxos/cli-e2e

Runs `dx` with `DX_HOST` set to a Composer dev server and checks that it acts on the app open in the browser.

```bash
moon run cli-e2e:e2e
```

The tests are in the `e2e` pool, which does not block a merge, and run on Chromium only: the browser is not what they test.
