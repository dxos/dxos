//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { Results } from './Results.ts';

const HOUR = 60 * 60_000;
const memory = makeMemoryClient(seedReports());

describe('Results', () => {
  let directory: string;
  let reads: { since: string; branch?: string }[];
  let now: number;
  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), 'vscode-qa-'));
    reads = [];
    now = Date.parse('2026-12-24T02:10:00.000Z');
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  /** A window of the editor: each has its own memory, and all share the directory. */
  const open = () =>
    new Results({
      directory,
      onChange: () => {},
      now: () => now,
      makeClient: () => ({
        getTestTotals: (query) => {
          reads.push(query);
          return memory
            .getTestTotals(query)
            .pipe(Effect.map((totals) => ({ ...totals, readAt: new Date(now).toISOString() })));
        },
      }),
    });

  const credentials = { url: 'https://qa.test', token: 'secret' };
  const options = { credentials, days: 30, branch: '' };

  test('one read serves every test and every window until it is old', async ({ expect }) => {
    const first = open();
    await Promise.all([first.refresh(options, HOUR), first.refresh(options, HOUR)]);
    const second = open();
    await second.refresh(options, HOUR);
    expect(reads).toEqual([{ since: '2026-11-24T02:10:00.000Z' }]);
    expect(second.loaded?.totals).toEqual(first.loaded?.totals);
    expect(second.loaded?.totals.tests.length).toBeGreaterThan(20);

    now += 2 * HOUR;
    await second.refresh(options, HOUR);
    await first.refresh(options, HOUR);
    expect(reads).toHaveLength(2);
    await first.refresh(options, 0);
    expect(reads).toHaveLength(3);
  });

  test('another branch, period or address is another question', async ({ expect }) => {
    const results = open();
    await results.refresh(options, HOUR);
    await results.refresh({ ...options, branch: 'main', days: 7 }, HOUR);
    expect(reads[1]).toEqual({ since: '2026-12-17T02:10:00.000Z', branch: 'main' });
    await results.refresh({ ...options, credentials: { ...credentials, url: 'https://other.test' } }, HOUR);
    expect(reads).toHaveLength(3);
  });

  test('without a token nothing is read or shown', async ({ expect }) => {
    const results = open();
    await results.refresh(options, HOUR);
    await results.refresh({ ...options, credentials: undefined }, HOUR);
    expect(results.status).toEqual({ type: 'no-token' });
    expect(results.loaded).toBeUndefined();
    expect(reads).toHaveLength(1);
  });

  test('a service that refuses is asked again only after a while, and the results stay', async ({ expect }) => {
    let requests = 0;
    const server = createServer((_, response) => {
      requests++;
      response.writeHead(401, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: { code: 'unauthorized', message: 'no', retryable: false } }));
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const address = server.address();
      const port = typeof address === 'object' ? address?.port : undefined;
      const remote = { ...options, credentials: { url: `http://127.0.0.1:${port}`, token: 'secret' } };
      const filled = open();
      await filled.refresh(remote, HOUR);
      now += 2 * HOUR;
      const results = new Results({ directory, onChange: () => {}, now: () => now });
      await results.refresh(remote, HOUR);
      await results.refresh(remote, HOUR);
      expect(results.status).toEqual({ type: 'failed', message: 'The QA service refused the token.' });
      expect(results.loaded).toBeDefined();
      expect(requests).toBe(1);
      now += 10 * 60_000;
      await results.refresh(remote, HOUR);
      expect(requests).toBe(2);
    } finally {
      server.close();
    }
  });

  test('an address that is not one, or that nobody answers, is a message', async ({ expect }) => {
    const results = new Results({ directory, onChange: () => {} });
    for (const url of ['not an address', 'http://127.0.0.1:9']) {
      await results.refresh({ ...options, credentials: { url, token: 'secret' } }, HOUR);
      expect(results.status).toMatchObject({ type: 'failed' });
      expect(JSON.stringify(results.status)).not.toContain('secret');
    }
  });
});
