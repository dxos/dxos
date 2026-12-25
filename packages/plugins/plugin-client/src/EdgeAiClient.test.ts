//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as EdgeAiClient from './EdgeAiClient.ts';

describe('EdgeAiClient.url', () => {
  test('is the client EDGE when no AI server is set', ({ expect }) => {
    expect(EdgeAiClient.url({ edge: { url: 'ws://127.0.0.1:8787' } })).toBe('ws://127.0.0.1:8787');
    expect(EdgeAiClient.url(undefined)).toBeUndefined();
  });

  test('is the entrypoint above the AI server when one is set', ({ expect }) => {
    const services = { edge: { url: 'ws://127.0.0.1:8787' }, ai: { server: 'https://preview.dxos.network/ai' } };
    expect(EdgeAiClient.url(services)).toBe('https://preview.dxos.network');
    expect(EdgeAiClient.url({ ai: { server: 'https://preview.dxos.network/ai/' } })).toBe(
      'https://preview.dxos.network',
    );
  });
});
