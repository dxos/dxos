//
// Copyright 2026 DXOS.org
//

import { afterAll, beforeAll, describe, test } from '@effect/vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { McpSession, bootstrapProfile, runDx } from '../../testing/index.ts';

const TIMEOUT = 240_000;

const TITLE = 'Written by dx eval, read by runScript';

/**
 * End-to-end: `dx mcp serve --code-mode` runs a `runScript` program on its worker thread against the space a
 * `dx eval` process wrote to, and the thread leaves the stdio protocol intact.
 */
describe('mcp serve --code-mode', () => {
  let home: string;
  let spaceId: string;
  let session: McpSession;

  beforeAll(async () => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'dx-mcp-code-mode-home-'));
    spaceId = bootstrapProfile(home);
    const created = runDx(
      [
        'eval',
        '--space-id',
        spaceId,
        '--dialect',
        'plain',
        `await add(await make('org.dxos.type.task', { title: '${TITLE}' })); await flush();`,
      ],
      { home, timeout: TIMEOUT },
    );
    if (created.status !== 0) {
      throw new Error(`dx eval failed: ${created.stderr}`);
    }
    session = await McpSession.open({ home, args: ['--code-mode'], timeout: TIMEOUT });
  }, 600_000);

  afterAll(async () => {
    await session?.close();
    fs.rmSync(home, { recursive: true, force: true });
  });

  test(
    'runScript reads the space and answers with what the program printed',
    async ({ expect }) => {
      const { text, isError } = await session.runScript(
        `const tasks = yield* Database.query(Filter.type(DXN.make('org.dxos.type.task'))).run;
         yield* print(tasks.map((task) => task.title));`,
        spaceId,
      );
      expect(isError).toBe(false);
      expect(text).toContain(TITLE);
      expect(text).toMatch(/---\n0 calls/);
    },
    TIMEOUT,
  );

  test(
    'a failing program answers with what it printed, then the error',
    async ({ expect }) => {
      const { text, isError } = await session.runScript(
        `yield* print('before'); yield* Effect.fail(new Error('boom'));`,
        spaceId,
      );
      expect(isError).toBe(true);
      expect(text).toMatch(/^before\nError: .*boom/);
    },
    TIMEOUT,
  );
});
