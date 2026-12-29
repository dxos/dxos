//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as EFK from './EFK.ts';
import * as EID from './EID.ts';
import { SpaceId } from './space-id.ts';
import * as URI from './URI.ts';

const SPACE = SpaceId.random();
const address = `echo-fk:${SPACE}:crm:organizations%2F12`;

describe('EFK', () => {
  test('make writes the one spelling', ({ expect }) => {
    expect(EFK.make({ spaceId: SPACE, mount: 'crm', id: 'organizations/12' })).toBe(address);
    expect(EFK.make({ spaceId: SPACE, mount: 'openalex', id: 'https://openalex.org/I27837315' })).toBe(
      `echo-fk:${SPACE}:openalex:https%3A%2F%2Fopenalex.org%2FI27837315`,
    );
  });

  test('encodeId keeps letters, digits and -._~ and encodes the rest in upper-case hex', ({ expect }) => {
    expect(EFK.encodeId('aZ09-._~')).toBe('aZ09-._~');
    expect(EFK.encodeId("a b!*'():%,é")).toBe('a%20b%21%2A%27%28%29%3A%25%2C%C3%A9');
    expect(() => EFK.encodeId('\uD800')).toThrow();
  });

  test('the parts read back', ({ expect }) => {
    const parsed = EFK.parse(address);
    expect([EFK.getSpaceId(parsed), EFK.getMount(parsed), EFK.getId(parsed)]).toEqual([
      SPACE,
      'crm',
      'organizations/12',
    ]);
  });

  test.for([
    `echo-fk:${SPACE}:crm:organizations/12`,
    `echo-fk:${SPACE}:crm:organizations%2f12`,
    `echo-fk:${SPACE}:crm:%41`,
    `echo-fk:${SPACE}:crm:%C3`,
    `echo-fk:${SPACE}:crm:a:b`,
    `echo-fk:${SPACE}:crm:`,
    `echo-fk:${SPACE}:c/rm:x`,
    'echo-fk::crm:x',
    'echo-fk:crm:x',
    `ECHO-FK:${SPACE}:crm:x`,
    `echo://${SPACE}/organizations`,
  ])('tryParse refuses %s', (uri, { expect }) => {
    expect(EFK.tryParse(uri)).toBeUndefined();
  });

  test('parse throws where tryParse refuses', ({ expect }) => {
    expect(() => EFK.parse(`echo-fk:${SPACE}:crm:a:b`)).toThrow();
  });

  test('make refuses a space, a mount or an id it cannot write', ({ expect }) => {
    expect(() => EFK.make({ spaceId: SPACE, mount: 'a:b', id: 'x' })).toThrow();
    expect(() => EFK.make({ spaceId: SPACE, mount: '', id: 'x' })).toThrow();
    expect(() => EFK.make({ spaceId: SPACE, mount: 'crm', id: '' })).toThrow();
    expect(() => EFK.make({ spaceId: SPACE, mount: 'crm', id: '\uDC00' })).toThrow();
    // Passes `SpaceId.isValid`, which checks only the prefix and the length.
    const spaceId = SpaceId.make(`B${':'.repeat(32)}`);
    expect(() => EFK.make({ spaceId, mount: 'crm', id: 'x' })).toThrow();
  });

  test('an address is no EID, and an EID is no address', ({ expect }) => {
    expect(EID.isEID(address)).toBe(false);
    expect(EFK.isEFK(`echo://${SPACE}`)).toBe(false);
    expect(URI.isURI(address)).toBe(true);
  });

  test('the schema accepts an address and refuses another uri', ({ expect }) => {
    const is = Schema.is(EFK.Schema);
    expect(is(address)).toBe(true);
    expect(is(`echo://${SPACE}`)).toBe(false);
  });
});
