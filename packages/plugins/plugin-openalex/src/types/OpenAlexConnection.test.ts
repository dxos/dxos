//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as OpenAlexConnection from './OpenAlexConnection.ts';

describe('OpenAlexConnection', () => {
  test('a connection with a key holds it in an access token', ({ expect }) => {
    const { connection, accessToken } = OpenAlexConnection.make({ key: '  not-a-real-key  ' });
    expect(connection.connectorId).toBe(OpenAlexConnection.CONNECTOR_ID);
    expect(accessToken?.source).toBe(OpenAlexConnection.SOURCE);
    expect(accessToken?.token).toBe('not-a-real-key');
    expect(connection.accessToken?.target).toBe(accessToken);
  });

  test('a connection with no key has no access token', ({ expect }) => {
    for (const key of [undefined, '', '  ']) {
      const { connection, accessToken } = OpenAlexConnection.make({ key });
      expect(connection.connectorId).toBe(OpenAlexConnection.CONNECTOR_ID);
      expect(accessToken).toBeUndefined();
      expect(connection.accessToken).toBeUndefined();
    }
  });
});
