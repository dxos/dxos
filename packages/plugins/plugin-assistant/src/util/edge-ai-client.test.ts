//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { edgeAiUrl } from './edge-ai-client.ts';

describe('edgeAiUrl', () => {
  test('is the client EDGE when no AI server is set', ({ expect }) => {
    expect(edgeAiUrl({ edge: { url: 'ws://127.0.0.1:8787' } })).toBe('ws://127.0.0.1:8787');
    expect(edgeAiUrl(undefined)).toBeUndefined();
  });

  test('is the entrypoint above the AI server when one is set', ({ expect }) => {
    const services = { edge: { url: 'ws://127.0.0.1:8787' }, ai: { server: 'https://preview.dxos.network/ai' } };
    expect(edgeAiUrl(services)).toBe('https://preview.dxos.network');
    expect(edgeAiUrl({ ai: { server: 'https://preview.dxos.network/ai/' } })).toBe('https://preview.dxos.network');
  });
});
