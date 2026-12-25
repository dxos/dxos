# @dxos/qa

One schema for the result of any test (unit, browser, storybook, e2e, performance), and the command that sends results to
the QA service. The design is in [SPEC.mdl](./SPEC.mdl).

## Push results

Every Vitest run writes its results to `test-results/qa-reports/`. The push command reads them, and also reads the reports
that Playwright and the performance harness already write.

```bash
moon run echo:test
node packages/common/qa/bin/qa.mjs push --dry-run
```

Without `--dry-run`, it needs `DX_QA_URL` and `DX_QA_TOKEN`. The command always exits 0: when a push fails, it prints a
warning.

## Read results

```ts
import { EffectEx } from "@dxos/effect";

import { QaService } from '@dxos/qa';

const matrix = await EffectEx.runPromise(QaService.makeClient({ url, token }).getMatrix({ kind: 'perf', runs: 30 }));
```

`@dxos/qa/testing` has 30 seeded runs and a client that reads them from memory.
