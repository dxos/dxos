//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { manifests, run } from './demo.ts';

describe('service samples', () => {
  test('every flavour builds a manifest naming the contract', async ({ expect }) => {
    const built = await manifests();
    expect(built.map((manifest) => [manifest.service.key, manifest.runtime.kind])).toEqual([
      ['org.dxos.service.textStats', 'hosted'],
      ['org.dxos.service.textStatsWorker', 'hosted'],
      ['org.example.service.textStats', 'external'],
    ]);
    for (const manifest of built) {
      expect(manifest.contracts).toEqual([
        { key: 'org.dxos.contract.textStats', version: '0.1.0', methods: ['count'] },
      ]);
    }
  });

  test('one client calls every flavour the same way', { timeout: 60_000 }, async ({ expect }) => {
    const answers = await run(['one two three']);
    expect(answers.map(({ flavour, host, result }) => [flavour, host, result])).toEqual([
      ['dxos', 'worker loader', { words: 3, characters: 13, by: 'dxos' }],
      ['worker', 'worker loader', { words: 3, characters: 13, by: 'worker' }],
      ['external', 'external url', { words: 3, characters: 13, by: 'external' }],
      ['dxos', 'in process', { words: 3, characters: 13, by: 'dxos' }],
    ]);
  });

  test('a provider failure reaches the caller as the call error', { timeout: 60_000 }, async ({ expect }) => {
    const answers = await run(['x'.repeat(10_001)]);
    for (const answer of answers.filter(({ flavour }) => flavour !== 'external')) {
      expect(answer.error).toContain('The text is too long.');
    }
  });
});
