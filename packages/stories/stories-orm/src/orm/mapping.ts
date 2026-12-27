//
// Copyright 2026 DXOS.org
//

import { type Type } from '@dxos/echo';
import { Organization, Person } from '@dxos/types';

/** How one ECHO field is derived from the columns of a foreign table. */
export type FieldMapping =
  | { kind: 'column'; field: string; column: string }
  /** Several columns joined into one string field; read-only. */
  | { kind: 'concat'; field: string; columns: readonly string[]; separator: string }
  /** An integer code column decoded to a string literal. */
  | { kind: 'enum'; field: string; column: string; values: Readonly<Record<number, string>> }
  /** A foreign key column that becomes a ref to another mapped type. */
  | { kind: 'ref'; field: string; column: string; target: string };

/** Binds one foreign table to one ECHO type. */
export type TypeMapping = {
  typename: string;
  type: Type.AnyObj;
  table: string;
  key: string;
  rowVersion: string;
  fields: readonly FieldMapping[];
};

/** One mounted database and the types it projects. */
export type Mount = {
  name: string;
  types: readonly TypeMapping[];
};

/**
 * Maps the `crm` fixture onto the existing `Organization` and `Person` types.
 * The fixture's names and shapes differ on purpose: split names, an integer stage code, one email column.
 */
export const crmMount: Mount = {
  name: 'crm',
  types: [
    {
      typename: 'org.dxos.type.organization',
      type: Organization.Organization,
      table: 'companies',
      key: 'company_id',
      rowVersion: 'rev',
      fields: [
        { kind: 'column', field: 'name', column: 'legal_name' },
        { kind: 'column', field: 'description', column: 'blurb' },
        { kind: 'column', field: 'website', column: 'homepage' },
        {
          kind: 'enum',
          field: 'status',
          column: 'stage',
          values: { 0: 'prospect', 1: 'qualified', 2: 'active', 3: 'commit', 4: 'reject' },
        },
      ],
    },
    {
      typename: 'org.dxos.type.person',
      type: Person.Person,
      table: 'employees',
      key: 'emp_id',
      rowVersion: 'rev',
      fields: [
        { kind: 'concat', field: 'fullName', columns: ['first_name', 'last_name'], separator: ' ' },
        { kind: 'column', field: 'jobTitle', column: 'title' },
        { kind: 'column', field: 'department', column: 'dept' },
        { kind: 'column', field: 'emails.0.value', column: 'email' },
        { kind: 'ref', field: 'organization', column: 'company_id', target: 'org.dxos.type.organization' },
      ],
    },
  ],
};
