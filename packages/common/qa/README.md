# @dxos/qa

One schema for the result of any test (unit, browser, storybook, e2e, performance), and the command that sends results to
the QA service. The design is in [SPEC.mdl](./SPEC.mdl).

## Push results

Every Vitest run writes its results to `test-results/qa-reports/`. The push command reads them, and also reads the reports
that Playwright and the performance harness already write.

```bash
moon run echo:test
pnpm qa:push --dry-run
```

Without `--dry-run`, it needs a token. Log in once per machine:

```bash
pnpm qa login
```

This reads the token from 1Password, checks it with the service and keeps it in `~/.config/dxos/qa.env`, which every
checkout and the VS Code extension read. `--stdin` takes the token from stdin instead; a push needs one with the scope `write`. `DX_QA_TOKEN` in the environment, or
in `.secrets/qa.env` of the checkout, goes before it. To log out, delete the file.

The push command always exits 0: when a push fails, it prints a
warning.

## Read results

```ts
import * as EffectEx from '@dxos/effect/EffectEx';
import { QaService } from '@dxos/qa';

const matrix = await EffectEx.runPromise(QaService.makeClient({ url, token }).getMatrix({ kind: 'perf', runs: 30 }));
```

`@dxos/qa/testing` has 30 seeded runs and a client that reads them from memory.
