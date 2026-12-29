//
// Copyright 2026 DXOS.org
//

import * as Schema from 'effect/Schema';
import { describe, test } from 'vitest';

import * as Mount from './Mount.ts';

const catalog: Mount.Catalog = {
  tables: [
    {
      name: 'contacts',
      columns: [
        { name: 'contact_id', type: 'INTEGER', primaryKey: true },
        { name: 'given', type: 'TEXT', primaryKey: false },
        { name: 'family', type: 'TEXT', primaryKey: false },
        { name: 'job', type: 'TEXT', primaryKey: false },
        { name: 'dept', type: 'TEXT', primaryKey: false },
        { name: 'mail', type: 'TEXT', primaryKey: false },
        { name: 'org_id', type: 'INTEGER', primaryKey: false },
        { name: 'ver', type: 'INTEGER', primaryKey: false },
      ],
    },
    {
      name: 'organizations',
      columns: [
        { name: 'org_id', type: 'INTEGER', primaryKey: true },
        { name: 'title', type: 'TEXT', primaryKey: false },
        { name: 'phase', type: 'INTEGER', primaryKey: false },
      ],
    },
  ],
};

const contacts: Mount.TypeMapping = {
  typename: 'org.dxos.type.person',
  version: '0.1.0',
  table: 'contacts',
  id: { kind: 'integer', columns: ['contact_id'] },
  rowVersion: { kind: 'column', column: 'ver' },
  writable: true,
  fields: [
    { kind: 'concat', field: 'fullName', columns: ['given', 'family'], separator: ' ' },
    { kind: 'column', field: 'jobTitle', column: 'job' },
    { kind: 'column', field: 'department', column: 'dept' },
    { kind: 'column', field: 'emails.0.value', column: 'mail', codec: 'string' },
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
    { kind: 'enum', field: 'status', column: 'phase', values: ['prospect', 'active'] },
    { kind: 'const', field: 'source', value: 'crm' },
  ],
};

const mount: Mount.Mount = { name: 'crm', source: 'crm', tag: 1, types: [contacts, organizations] };

const withContacts = (patch: Partial<Mount.TypeMapping>): Mount.Mount => ({
  ...mount,
  types: [{ ...contacts, ...patch }, organizations],
});

const withField = (index: number, field: Mount.FieldMapping): Mount.Mount =>
  withContacts({ fields: contacts.fields.map((current, position) => (position === index ? field : current)) });

describe('Mount', () => {
  test('a valid mount has no issues', ({ expect }) => {
    expect(Mount.validate(mount, catalog)).toEqual([]);
  });

  test('names the table the source lacks', ({ expect }) => {
    expect(Mount.validate(withContacts({ table: 'nope' }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.table', message: 'Table not in source: nope' },
    ]);
  });

  test('names the column the source lacks', ({ expect }) => {
    expect(Mount.validate(withField(1, { kind: 'column', field: 'jobTitle', column: 'nope' }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.fields.1.column', message: 'Column not in source: contacts.nope' },
    ]);
  });

  test('rejects a tag outside 16 bits', ({ expect }) => {
    expect(Mount.validate({ ...mount, tag: 65536 }, catalog)).toEqual([
      { severity: 'error', path: 'tag', message: 'Tag must be an integer from 0 to 65535' },
    ]);
  });

  test('rejects a ref whose target no mount maps', ({ expect }) => {
    const unmapped = withField(4, { kind: 'ref', field: 'organization', columns: ['org_id'], target: 'x.y' });
    expect(Mount.validate(unmapped, catalog)).toEqual([
      { severity: 'error', path: 'types.0.fields.4.target', message: 'Type is not mapped: x.y' },
    ]);
    expect(Mount.validate(unmapped, catalog, { typenames: ['x.y'] })).toEqual([]);
  });

  test('rejects a ref over more than one column', ({ expect }) => {
    const compound = withField(4, {
      kind: 'ref',
      field: 'organization',
      columns: ['org_id', 'ver'],
      target: 'org.dxos.type.organization',
    });
    expect(Mount.validate(compound, catalog)).toEqual([
      { severity: 'error', path: 'types.0.fields.4.columns', message: 'A ref takes exactly one column' },
    ]);
  });

  test('rejects a ref to a target with a multi-column id', ({ expect }) => {
    const compound: Mount.Mount = {
      ...mount,
      types: [contacts, { ...organizations, id: { kind: 'hash', columns: ['org_id', 'phase'] } }],
    };
    expect(Mount.validate(compound, catalog)).toEqual([
      {
        severity: 'error',
        path: 'types.0.fields.4.target',
        message: 'A ref needs a target with a one-column id: org.dxos.type.organization',
      },
    ]);
  });

  test('takes a relation to a mapped type, and rejects one that is mapped twice or to no type', ({ expect }) => {
    const employer: Mount.RelationMapping = {
      typename: 'org.dxos.relation.employer',
      version: '0.1.0',
      columns: ['org_id'],
      target: 'org.dxos.type.organization',
    };
    expect(Mount.validate(withContacts({ relations: [employer] }), catalog)).toEqual([]);
    expect(Mount.validate(withContacts({ relations: [employer, employer] }), catalog)).toEqual([
      {
        severity: 'error',
        path: 'types.0.relations.1.typename',
        message: 'Relation is mapped twice: org.dxos.relation.employer',
      },
    ]);
    expect(Mount.validate(withContacts({ relations: [{ ...employer, target: 'x.y' }] }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.relations.0.target', message: 'Type is not mapped: x.y' },
    ]);
    expect(Mount.validate(withContacts({ relations: [{ ...employer, columns: ['nope'] }] }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.relations.0.columns.0', message: 'Column not in source: contacts.nope' },
    ]);
  });

  test('rejects two fields with one path', ({ expect }) => {
    const duplicate: Mount.Mount = {
      ...mount,
      types: [
        contacts,
        { ...organizations, fields: [...organizations.fields, { kind: 'const', field: 'name', value: 'x' }] },
      ],
    };
    expect(Mount.validate(duplicate, catalog)).toEqual([
      { severity: 'error', path: 'types.1.fields.3.field', message: 'Field is mapped twice: name' },
    ]);
  });

  test('rejects a type mapped twice', ({ expect }) => {
    const duplicate: Mount.Mount = {
      ...mount,
      types: [contacts, organizations, { ...organizations, table: 'contacts', fields: [], id: contacts.id }],
    };
    expect(Mount.validate(duplicate, catalog)).toEqual([
      {
        severity: 'error',
        path: 'types.2.typename',
        message: 'Type is mapped twice: org.dxos.type.organization',
      },
    ]);
  });

  test('rejects two types over one table', ({ expect }) => {
    const shared: Mount.Mount = {
      ...mount,
      types: [contacts, organizations, { ...organizations, typename: 'org.dxos.type.company' }],
    };
    expect(Mount.validate(shared, catalog)).toEqual([
      { severity: 'error', path: 'types.2.table', message: 'Table is mapped twice: organizations' },
    ]);
  });

  test('rejects extras, which nothing reads', ({ expect }) => {
    expect(Mount.validate(withContacts({ extras: 'other' }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.extras', message: 'Unmapped columns are not supported' },
    ]);
  });

  test('rejects a field path that reaches a prototype', ({ expect }) => {
    for (const field of ['__proto__.polluted', 'constructor', 'emails.0.prototype.value']) {
      expect(Mount.validate(withField(1, { kind: 'column', field, column: 'job' }), catalog)).toEqual([
        { severity: 'error', path: 'types.0.fields.1.field', message: `Field path is not allowed: ${field}` },
      ]);
    }
  });

  test('rejects a field that overwrites the identity of the object', ({ expect }) => {
    for (const field of ['id', '@type', '@meta', '@meta.keys']) {
      expect(Mount.validate(withField(1, { kind: 'column', field, column: 'job' }), catalog)).toEqual([
        { severity: 'error', path: 'types.0.fields.1.field', message: `Field is reserved: ${field}` },
      ]);
    }
    expect(Mount.validate(withField(1, { kind: 'column', field: 'job.id', column: 'job' }), catalog)).toEqual([]);
  });

  test('rejects an array index past the bound', ({ expect }) => {
    const withIndex = (index: number) => withField(1, { kind: 'column', field: `urls.${index}.value`, column: 'job' });
    expect(Mount.validate(withIndex(Mount.MAX_ARRAY_INDEX), catalog)).toEqual([]);
    expect(Mount.validate(withIndex(Mount.MAX_ARRAY_INDEX + 1), catalog)).toEqual([
      { severity: 'error', path: 'types.0.fields.1.field', message: 'Array index is over 1000: urls.1001.value' },
    ]);
  });

  test('rejects a concat without a column', ({ expect }) => {
    const empty = withField(0, { kind: 'concat', field: 'fullName', columns: [], separator: ' ' });
    expect(Mount.validate(empty, catalog)).toEqual([
      { severity: 'error', path: 'types.0.fields.0.columns', message: 'A concat needs at least one column' },
    ]);
  });

  test('rejects an id column that is not in the table', ({ expect }) => {
    expect(Mount.validate(withContacts({ id: { kind: 'integer', columns: ['nope'] } }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.id.columns.0', message: 'Column not in source: contacts.nope' },
    ]);
  });

  test('rejects an integer id without exactly one column', ({ expect }) => {
    for (const columns of [[], ['contact_id', 'org_id']]) {
      expect(Mount.validate(withContacts({ id: { kind: 'integer', columns } }), catalog)).toEqual([
        { severity: 'error', path: 'types.0.id.columns', message: 'An integer id needs exactly one column' },
      ]);
    }
  });

  test('rejects a column id without exactly one column', ({ expect }) => {
    for (const columns of [[], ['contact_id', 'org_id']]) {
      expect(Mount.validate(withContacts({ id: { kind: 'column', columns } }), catalog)).toEqual([
        { severity: 'error', path: 'types.0.id.columns', message: 'A column id needs exactly one column' },
      ]);
    }
  });

  test('rejects a hash id without a column', ({ expect }) => {
    expect(Mount.validate(withContacts({ id: { kind: 'hash', columns: [] } }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.id.columns', message: 'A hash id needs at least one column' },
    ]);
    expect(Mount.validate(withContacts({ id: { kind: 'hash', columns: ['contact_id', 'org_id'] } }), catalog)).toEqual(
      [],
    );
  });

  test('rejects writable without a rowVersion', ({ expect }) => {
    expect(Mount.validate(withContacts({ rowVersion: undefined }), catalog)).toEqual([
      { severity: 'error', path: 'types.0.rowVersion', message: 'A writable type needs a rowVersion' },
    ]);
  });

  test('two mounts of one space take two names', ({ expect }) => {
    const other = { ...mount, source: 'other', tag: 2 };
    expect(Mount.validateSet([mount, { ...other, name: 'other' }])).toEqual([]);
    expect(Mount.validateSet([mount, { ...other, name: 'other' }, other])).toEqual([
      { severity: 'error', path: '2.name', message: `Name is used by two mounts: ${mount.name}` },
    ]);
  });

  test('the structure is checked without a catalog', ({ expect }) => {
    expect(Mount.validateStructure(mount)).toEqual([]);
    const broken: Mount.Mount = {
      ...mount,
      tag: -1,
      types: [
        {
          ...contacts,
          table: 'nope',
          extras: 'other',
          rowVersion: undefined,
          id: { kind: 'integer', columns: [] },
          fields: [
            { kind: 'column', field: 'id', column: 'external_id' },
            { kind: 'const', field: 'id', value: 'x' },
            { kind: 'concat', field: 'fullName', columns: [], separator: ' ' },
            { kind: 'ref', field: 'organization', columns: ['org_id'], target: 'x.y' },
          ],
        },
        { ...organizations, table: 'nope' },
        { ...organizations, table: 'other' },
      ],
    };
    const issues = Mount.validateStructure(broken);
    expect(issues.map(({ path }) => path)).toEqual([
      'tag',
      'types.0.extras',
      'types.0.id.columns',
      'types.0.rowVersion',
      'types.0.fields.0.field',
      'types.0.fields.1.field',
      'types.0.fields.1.field',
      'types.0.fields.2.columns',
      'types.0.fields.3.target',
      'types.1.table',
      'types.2.typename',
    ]);
    // The catalog only adds to them.
    expect(Mount.validate(broken, catalog).filter(({ message }) => !message.includes('not in source'))).toEqual(issues);
  });

  test('the structure takes a ref to a type of another mount', ({ expect }) => {
    const other = withField(4, { kind: 'ref', field: 'organization', columns: ['org_id'], target: 'x.y' });
    expect(Mount.validateStructure(other)).toMatchObject([{ path: 'types.0.fields.4.target' }]);
    expect(Mount.validateStructure(other, { typenames: ['x.y'] })).toEqual([]);
  });

  test('a mount with nothing writable is read-only', ({ expect }) => {
    expect(Mount.validateReadOnly({ ...mount, types: [organizations] })).toEqual([]);
  });

  test('a read-only mount rejects a writable type, a rowVersion and a writable field', ({ expect }) => {
    const only = (patch: Partial<Mount.TypeMapping>): Mount.Mount => ({
      ...mount,
      types: [{ ...organizations, ...patch }],
    });
    expect(Mount.validateReadOnly(only({ writable: true }))).toEqual([
      { severity: 'error', path: 'types.0.writable', message: 'A read-only source takes no writable type' },
    ]);
    expect(Mount.validateReadOnly(only({ rowVersion: { kind: 'system' } }))).toEqual([
      { severity: 'error', path: 'types.0.rowVersion', message: 'A read-only source takes no rowVersion' },
    ]);
    const fields: Mount.FieldMapping[] = [
      { kind: 'column', field: 'name', column: 'title' },
      { kind: 'column', field: 'stage', column: 'phase', writable: true },
    ];
    expect(Mount.validateReadOnly(only({ fields }))).toEqual([
      { severity: 'error', path: 'types.0.fields.1.writable', message: 'A read-only source takes no writable field' },
    ]);
  });

  test('the schema keeps the fields of web API sources', ({ expect }) => {
    const web: Mount.Mount = {
      ...mount,
      types: [
        {
          ...organizations,
          id: { kind: 'integer', columns: ['org_id'], strip: 'https://openalex.org/I' },
          fields: [
            { kind: 'column', field: 'name', column: 'title', filter: 'name', search: 'name.search', sort: 'name' },
            { kind: 'ref', field: 'authors', columns: ['authors'], target: 'x.y', many: true, filter: 'author.id' },
          ],
        },
      ],
    };
    expect(Schema.decodeUnknownSync(Mount.Mount)(JSON.parse(JSON.stringify(web)))).toEqual(web);
  });

  test('the schema round-trips through JSON', ({ expect }) => {
    expect(Schema.decodeUnknownSync(Mount.Mount)(JSON.parse(JSON.stringify(mount)))).toEqual(mount);
  });

  test.for(['', 'crm:eu', 'crm/eu', 'crm eu', 'crmé'])(
    'a name that does not fit an address: %s',
    (name, { expect }) => {
      expect(Mount.validateStructure({ ...mount, name })).toContainEqual(
        expect.objectContaining({ severity: 'error', path: 'name' }),
      );
    },
  );

  test.for(['crm', 'crm-2.eu_~'])('a name that fits an address: %s', (name, { expect }) => {
    expect(Mount.validateStructure({ ...mount, name })).toEqual([]);
  });

  test('a mount has a label', ({ expect }) => {
    expect(Schema.decodeUnknownSync(Mount.Mount)({ ...mount, label: 'CRM (EU)' }).label).toBe('CRM (EU)');
  });
});
