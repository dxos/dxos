//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { describe, expect, test } from 'vitest';

import { Obj, Ref } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { EID, SpaceId } from '@dxos/keys';
import { Organization, Person } from '@dxos/types';

import * as Mount from './Mount.ts';
import * as Row from './Row.ts';
import * as RowId from './RowId.ts';

const contacts: Mount.TypeMapping = {
  typename: 'org.dxos.type.person',
  version: '0.1.0',
  table: 'contacts',
  id: { kind: 'integer', columns: ['contact_id'] },
  rowVersion: { kind: 'column', column: 'ver' },
  writable: false,
  fields: [
    { kind: 'concat', field: 'fullName', columns: ['given', 'family'], separator: ' ' },
    { kind: 'column', field: 'jobTitle', column: 'job' },
    { kind: 'column', field: 'emails.0.value', column: 'mail' },
    { kind: 'ref', field: 'organization', columns: ['org_id'], target: 'org.dxos.type.organization' },
  ],
};

const organizations: Mount.TypeMapping = {
  typename: 'org.dxos.type.organization',
  version: '0.1.0',
  table: 'organizations',
  id: { kind: 'integer', columns: ['org_id'] },
  writable: false,
  fields: [
    { kind: 'column', field: 'name', column: 'title' },
    { kind: 'enum', field: 'status', column: 'phase', values: ['prospect', 'qualified', 'active', 'commit', 'reject'] },
  ],
};

const crmMount: Mount.Mount = { name: 'crm', source: 'crm', tag: 1, types: [contacts, organizations] };

const contactRow = {
  contact_id: 42,
  given: 'Ada',
  family: 'Lovelace',
  job: 'Engineer',
  mail: 'ada@example.com',
  org_id: 7,
  ver: 3,
};

const organizationRow = { org_id: 7, title: 'Analytical Engines', phase: 2 };

const run = EffectEx.runPromise;

const toJson = (mapping: Mount.TypeMapping, row: Row.SqlRow, mounts: readonly Mount.Mount[] = [crmMount]) =>
  run(Row.toEchoJson(crmMount, mapping, row, { mounts }));

describe('Row', () => {
  test('a mapped row equals the JSON of the same object made in ECHO', async ({ expect }) => {
    const json = await toJson(contacts, contactRow);
    const expected = Obj.toJSON(
      Obj.make(Person.Person, {
        id: json.id,
        fullName: 'Ada Lovelace',
        jobTitle: 'Engineer',
        emails: [{ value: 'ada@example.com' }],
        organization: Ref.fromURI(EID.make({ entityId: await run(RowId.encode(crmMount, organizations, [7n])) })),
        [Obj.Meta]: { keys: [{ source: 'crm', id: 'contacts/42' }] },
      }),
    );
    expect(json).toEqual(expected);
    expect(json.id).toBe(await run(RowId.encode(crmMount, contacts, [42n])));
    expect(json.organization).toEqual({ '/': expect.any(String) });
  });

  test('a null column is absent, not null', async () => {
    const json = await toJson(contacts, { ...contactRow, job: null, family: null, mail: null, org_id: null });
    expect('jobTitle' in json).toBe(false);
    expect('emails' in json).toBe(false);
    expect('organization' in json).toBe(false);
    expect(json.fullName).toBe('Ada');
  });

  test('an enum code becomes its literal', async () => {
    const json = await toJson(organizations, organizationRow);
    expect(json.status).toBe('active');
    expect(json['@type']).toBe(Obj.toJSON(Obj.make(Organization.Organization, {}))['@type']);
  });

  test('a ref whose target no mount maps is omitted', async () => {
    const mount = { ...crmMount, types: [contacts] };
    const json = await run(Row.toEchoJson(mount, contacts, contactRow, { mounts: [mount] }));
    expect('organization' in json).toBe(false);
  });

  test('a ref to a target with a multi-column id is omitted', async ({ expect }) => {
    const target: Mount.TypeMapping = { ...organizations, id: { kind: 'hash', columns: ['org_id', 'phase'] } };
    const mount = { ...crmMount, types: [contacts, target] };
    const json = await run(Row.toEchoJson(mount, contacts, contactRow, { mounts: [mount] }));
    expect('organization' in json).toBe(false);
    expect(json.fullName).toBe('Ada Lovelace');
  });

  test('a null column leaves no hole in an array', async ({ expect }) => {
    const mapping: Mount.TypeMapping = {
      ...contacts,
      fields: [
        { kind: 'column', field: 'emails.0.value', column: 'mail' },
        { kind: 'column', field: 'emails.1.value', column: 'other' },
        { kind: 'column', field: 'urls.1.value', column: 'site' },
        { kind: 'column', field: 'tags', column: 'tags', codec: 'json' },
      ],
    };
    const json = await toJson(mapping, {
      contact_id: 1,
      mail: null,
      other: 'ada@example.org',
      site: 'https://example.com',
      tags: '["a",null]',
    });
    expect(json.emails).toStrictEqual([{ value: 'ada@example.org' }]);
    expect(json.urls).toStrictEqual([{ value: 'https://example.com' }]);
    expect(json.tags).toStrictEqual(['a', null]);
  });

  test('an array is indexed only by a small decimal segment', async ({ expect }) => {
    const mapping: Mount.TypeMapping = {
      ...contacts,
      fields: [
        { kind: 'column', field: 'emails.0.value', column: 'mail' },
        { kind: 'column', field: 'emails.1e7.value', column: 'other' },
        { kind: 'column', field: 'emails.0x989680.value', column: 'other' },
        { kind: 'column', field: `emails.${Mount.MAX_ARRAY_INDEX + 1}.value`, column: 'other' },
      ],
    };
    const json = await toJson(mapping, { contact_id: 1, mail: 'ada@example.com', other: 'ada@example.org' });
    expect(json.emails).toStrictEqual([{ value: 'ada@example.com' }]);
  });

  test('a field path never reaches a prototype', async ({ expect }) => {
    const paths = ['__proto__.polluted', 'constructor.prototype.polluted', 'emails.0.__proto__.polluted'];
    const mapping: Mount.TypeMapping = {
      ...contacts,
      fields: [
        ...paths.map((field) => ({ kind: 'column' as const, field, column: 'job' })),
        { kind: 'column', field: 'toString.polluted', column: 'job' },
        { kind: 'column', field: 'jobTitle', column: 'job' },
      ],
    };
    const json = await toJson(mapping, contactRow);
    expect(Reflect.get({}, 'polluted')).toBeUndefined();
    expect(Reflect.get(Object.prototype.toString, 'polluted')).toBeUndefined();
    expect(Object.keys(json)).toEqual(['id', '@type', '@meta', 'toString', 'jobTitle']);
    expect(json.jobTitle).toBe('Engineer');
  });

  test('a constant is not shared between rows', async ({ expect }) => {
    const value = { items: [], kind: 'list' };
    const mapping: Mount.TypeMapping = {
      ...contacts,
      fields: [
        { kind: 'const', field: 'data', value },
        { kind: 'column', field: 'data.items.0', column: 'job' },
      ],
    };
    const first = await toJson(mapping, { contact_id: 1, job: 'first' });
    const second = await toJson(mapping, { contact_id: 2, job: 'second' });
    expect(first.data).toEqual({ items: ['first'], kind: 'list' });
    expect(second.data).toEqual({ items: ['second'], kind: 'list' });
    expect(value).toEqual({ items: [], kind: 'list' });
  });

  test('codecs convert column values to JSON', async () => {
    const mapping: Mount.TypeMapping = {
      ...organizations,
      fields: [
        { kind: 'column', field: 'millis', column: 'millis', codec: 'unix-ms' },
        { kind: 'column', field: 'seconds', column: 'seconds', codec: 'unix-s' },
        { kind: 'column', field: 'data', column: 'data', codec: 'json' },
        { kind: 'column', field: 'flag', column: 'flag', codec: 'boolean' },
        { kind: 'column', field: 'bytes', column: 'bytes', codec: 'bytes' },
        { kind: 'column', field: 'large', column: 'large' },
      ],
    };
    const json = await toJson(mapping, {
      org_id: 1,
      millis: 1_000,
      seconds: 1n,
      data: '{"tags":["a"]}',
      flag: 0,
      bytes: new Uint8Array([1, 2, 3]),
      large: 5n,
    });
    expect(json).toMatchObject({
      millis: '1970-01-01T00:00:01.000Z',
      seconds: '1970-01-01T00:00:01.000Z',
      data: { tags: ['a'] },
      flag: false,
      bytes: { '/': { bytes: 'AQID' } },
      large: 5,
    });
  });

  test('each codec shows the stored values of its grammar and no other', ({ expect }) => {
    const shown = (codec: Mount.Codec, value: unknown) =>
      Row.readValue({ kind: 'column', field: 'value', column: 'value', codec }, { value });
    const blob = new Uint8Array([0x31]);
    const cases: [Mount.Codec, unknown, unknown][] = [
      ['number', 1.5, 1.5],
      ['number', 0.1 + 0.2, 0.1 + 0.2],
      ['number', -0, 0],
      ['number', 9007199254740993n, 2 ** 53],
      ['number', '+5', 5],
      ['number', '-0', 0],
      ['number', '007', 7],
      ['number', '1.50', 1.5],
      ['number', '9223372036854775808', 2 ** 63],
      ['number', '9223372036854775809', undefined],
      ['number', '0.1234567890123456', undefined],
      ...['0x10', '1e3', '1E3', ' 12 ', '.5', '5.', 'Infinity', 'NaN', '', 'abc', '12abc', '12\n', '\u0661'].map(
        (text): [Mount.Codec, unknown, unknown] => ['number', text, undefined],
      ),
      ...[Number.POSITIVE_INFINITY, Number.NaN, blob, true, [1]].map((value): [Mount.Codec, unknown, unknown] => [
        'number',
        value,
        undefined,
      ]),
      ['boolean', 0, false],
      ['boolean', 2, true],
      ['boolean', '0.0', false],
      ['boolean', 'true', true],
      ['boolean', 'false', false],
      ['boolean', false, false],
      ['boolean', 'TRUE', undefined],
      ['boolean', '0x0', undefined],
      ['boolean', '', undefined],
      ['boolean', blob, undefined],
      ['string', ' a ', ' a '],
      ['string', '', ''],
      ['string', true, 'true'],
      ['string', 9007199254740993n, '9007199254740993'],
      ['string', 1.5, '1.5'],
      ['string', -0, '0'],
      ['string', 0.0001, '0.0001'],
      ['string', 0.00001, undefined],
      ['string', 0.1 + 0.2, undefined],
      ['string', 1e21, undefined],
      ['string', 2 ** 53, undefined],
      ['string', 'a\0b', undefined],
      ['string', blob, undefined],
      ['unix-ms', '1000', '1970-01-01T00:00:01.000Z'],
      ['unix-ms', 1.9, '1970-01-01T00:00:00.001Z'],
      ['unix-ms', 253_402_300_799_999, '9999-12-31T23:59:59.999Z'],
      ['unix-ms', 253_402_300_800_000, undefined],
      ['unix-ms', -62_167_219_200_001, undefined],
      ['unix-ms', '1970-01-01T00:00:01.000Z', undefined],
      ['unix-s', 1.5, '1970-01-01T00:00:01.500Z'],
      ['unix-s', '1e3', undefined],
      ['unix-s', blob, undefined],
    ];
    for (const [codec, value, expected] of cases) {
      expect(shown(codec, value), `${codec} ${String(value)}`).toBe(expected);
    }
  });

  test('stripKey removes the prefix an id column carries', () => {
    const mapping: Mount.TypeMapping = {
      ...organizations,
      id: { kind: 'integer', columns: ['org_id'], strip: 'https://openalex.org/I' },
    };
    expect(Row.stripKey(mapping, 'https://openalex.org/I27837315')).toBe('27837315');
    expect(Row.stripKey(mapping, '27837315')).toBe('27837315');
    expect(Row.stripKey(mapping, 27837315)).toBe(27837315);
    expect(Row.stripKey(organizations, 'https://openalex.org/I1')).toBe('https://openalex.org/I1');
    expect(Row.keyOf(mapping, { org_id: 'https://openalex.org/I27837315' })).toEqual([27837315n]);
  });

  test('a many ref becomes one ref per key, in order', async ({ expect }) => {
    const target: Mount.TypeMapping = {
      ...organizations,
      id: { kind: 'integer', columns: ['org_id'], strip: 'https://openalex.org/I' },
    };
    const mapping: Mount.TypeMapping = {
      ...contacts,
      fields: [{ kind: 'ref', field: 'organizations', columns: ['org_ids'], target: target.typename, many: true }],
    };
    const mount = { ...crmMount, types: [mapping, target] };
    const toRefs = (orgIds: unknown) =>
      run(Row.toEchoJson(mount, mapping, { ...contactRow, org_ids: orgIds }, { mounts: [mount] }));
    const refTo = async (key: bigint) => ({
      '/': EID.make({ entityId: await run(RowId.encode(mount, target, [key])) }),
    });

    const json = await toRefs(['11', 'https://openalex.org/I12']);
    expect(json.organizations).toEqual([await refTo(11n), await refTo(12n)]);
    expect('organizations' in (await toRefs([]))).toBe(false);
    expect('organizations' in (await toRefs(null))).toBe(false);
    await expect(toRefs('11')).rejects.toThrow(/Invalid keys in org_ids/);
  });

  test('a row whose key has a lone surrogate is a typed failure, as no address can name it', async ({ expect }) => {
    const mapping: Mount.TypeMapping = { ...organizations, id: { kind: 'hash', columns: ['org_id'] } };
    const convert = (key: string) =>
      Row.toEchoJson(crmMount, mapping, { org_id: key, title: 'Analytical' }, { mounts: [crmMount] });
    expect(await run(Effect.flip(convert('a\ud800')))).toMatchObject({
      _tag: 'UnaddressableRowError',
      message: expect.stringContaining('organizations'),
    });
    // A whole pair is one character.
    expect((await run(convert('a\u{1F600}')))['@meta']).toEqual({
      keys: [{ source: 'crm', id: 'organizations/a%F0%9F%98%80' }],
    });
  });

  test('with a space a ref is the address of its target', async ({ expect }) => {
    const spaceId = SpaceId.random();
    const local = await toJson(contacts, contactRow);
    expect(local.organization).toEqual({ '/': expect.stringMatching(/^echo:\/\/\//) });
    const placed = await run(Row.toEchoJson(crmMount, contacts, contactRow, { mounts: [crmMount], spaceId }));
    expect(placed).toEqual({ ...local, organization: { '/': `echo-fk:${spaceId}:crm:organizations%2F7` } });
  });

  test('with a space a ref to a row no address can name is a typed failure', async ({ expect }) => {
    const target: Mount.TypeMapping = { ...organizations, id: { kind: 'hash', columns: ['org_id'] } };
    const mounts = [{ ...crmMount, types: [contacts, target] }];
    const row = { ...contactRow, org_id: 'a\ud800' };
    expect((await run(Row.toEchoJson(mounts[0], contacts, row, { mounts }))).organization).toBeDefined();
    const placed = Row.toEchoJson(mounts[0], contacts, row, { mounts, spaceId: SpaceId.random() });
    expect(await run(Effect.flip(placed))).toMatchObject({ _tag: 'UnaddressableRowError' });
  });

  test('keyOf prefers the text alias of an integer key', () => {
    expect(Row.keyOf(contacts, { contact_id: 9007199254740992, __key0: '9007199254740993' })).toEqual([
      9007199254740993n,
    ]);
    expect(() => Row.keyOf(contacts, { contact_id: 2 ** 53 })).toThrow(/contacts\.contact_id/);
  });

  test('versionOf reads the version column as a string', () => {
    expect(Row.versionOf(crmMount, contacts, contactRow)).toEqual({ kind: 'row', mount: 'crm', version: '3' });
    expect(Row.versionOf(crmMount, organizations, organizationRow).version).toBe('');
    // A null version is no version, not the text `null`.
    expect(Row.versionOf(crmMount, contacts, { ...contactRow, ver: null }).version).toBe('');
  });
});
