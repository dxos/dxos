//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as SqlService from './SqlService.ts';

describe('SqlService', () => {
  test('values keep their storage class over a JSON transport', ({ expect }) => {
    // What an RPC transport applies to the payload; without it the bytes never leave their native form.
    const codec = Schema.toCodecJson(SqlService.ExecuteRequest);
    const params = [null, true, 1.5, 'AQID', new Uint8Array([1, 2, 3]), new Uint8Array(), 9_007_199_254_740_993n];
    const wire = JSON.stringify(Schema.encodeSync(codec)({ database: 'test', sql: 'SELECT ?', params }));
    expect(Schema.decodeUnknownSync(codec)(JSON.parse(wire)).params).toEqual(params);
  });
});
