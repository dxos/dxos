//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { InvalidHostError, parseHostAddress } from './address.ts';

describe('parseHostAddress', () => {
  test('a dev server URL', ({ expect }) => {
    expect(parseHostAddress('http://localhost:5173/some/page?x=1')).toEqual({
      url: 'ws://localhost:5173/.well-known/dx-host?role=cli',
      label: 'http://localhost:5173',
    });
    expect(parseHostAddress('https://local.composer.space')).toMatchObject({
      url: 'wss://local.composer.space/.well-known/dx-host?role=cli',
    });
  });

  test('a host and port without a protocol', ({ expect }) => {
    expect(parseHostAddress('localhost:5174')).toMatchObject({ label: 'http://localhost:5174' });
    expect(parseHostAddress('127.0.0.1:5174')).toMatchObject({ label: 'http://127.0.0.1:5174' });
    expect(parseHostAddress('[::1]:5174')).toMatchObject({ label: 'http://[::1]:5174' });
  });

  test('a desktop app', ({ expect }) => {
    expect(parseHostAddress('composer-staging', '/state')).toEqual({
      url: 'ws+unix:///state/run/composer-staging.sock:/.well-known/dx-host?role=cli',
      label: 'composer-staging',
    });
    expect(parseHostAddress('unix:///tmp/dx.sock')).toMatchObject({
      url: 'ws+unix:///tmp/dx.sock:/.well-known/dx-host?role=cli',
    });
  });

  test('rejects anything else', ({ expect }) => {
    for (const value of ['', 'true', 'false', '1', '0', 'unix://relative', 'http://', 'ftp://host', '../escape']) {
      expect(() => parseHostAddress(value), value).toThrow(InvalidHostError);
    }
  });
});
