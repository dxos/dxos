//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { CLIENTS, EMAILS } from '../fixtures/index.ts';
import { route } from './router.ts';

describe('route', () => {
  test('sends an address to the client that owns its domain', ({ expect }) => {
    expect(route('ada@northbank.example', CLIENTS)).toBe('northbank');
    expect(route(' Bram@TALLYPAY.example ', CLIENTS)).toBe('tallypay');
  });

  test('matches the whole domain only', ({ expect }) => {
    expect(route('ada@northbank.example.org', CLIENTS)).toBeUndefined();
    expect(route('ada@mail.northbank.example', CLIENTS)).toBeUndefined();
    expect(route('northbank.example@mailbox.example', CLIENTS)).toBeUndefined();
    expect(route(undefined, CLIENTS)).toBeUndefined();
    expect(route('', CLIENTS)).toBeUndefined();
  });

  test('finds a client for every scripted email but two', ({ expect }) => {
    const unknown = EMAILS.filter(({ from }) => route(from.email, CLIENTS) === undefined);
    expect(unknown.map(({ key }) => key)).toEqual(['un-1', 'un-2']);
    for (const { key } of CLIENTS) {
      expect(EMAILS.filter(({ from }) => route(from.email, CLIENTS) === key)).toHaveLength(8);
    }
  });
});
