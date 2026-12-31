//
// Copyright 2026 DXOS.org
//

// What HALO holds of Alien Labs beside its identities: the groups, and what each group or actor was given access to.
// No service makes a group or says who is in one; a group reaches a service by the grants it holds there.

import { Principal } from '@dxos/permission';

import { type Membership } from './membership.ts';

/** A collection of actors and of other groups, owned by HALO and a principal of its own. */
export type Group = Membership & {
  name: string;
  description: string;
};

const group = (id: string, name: string, description: string, members: readonly string[]): Group => ({
  id,
  name,
  description,
  principal: Principal.make(`group://alienlabs.io/${id}`),
  members,
});

export const GROUPS: readonly Group[] = [
  group('everyone', 'Alien Labs', 'Everyone at the company', [
    'leadership',
    'engineering',
    'product',
    'go-to-market',
    'people-operations',
  ]),
  group('leadership', 'Leadership', 'Runs the company and owns the plan', ['emp_mireille']),
  group('engineering', 'Engineering', 'Builds and runs Cairn', [
    'emp_astrid',
    'emp_omar',
    'emp_felix',
    'emp_june',
    'emp_tomas',
    'emp_anika',
    'emp_hana',
  ]),
  group('product', 'Product & Design', 'Decides what Cairn does next and how it looks', ['emp_lucia', 'emp_ben']),
  group('go-to-market', 'Go-to-Market', 'Sales, customer success and developer relations', [
    'emp_dario',
    'emp_noor',
    'emp_kofi',
  ]),
  group('people-operations', 'People Operations', 'Hiring, payroll, benefits and compensation', ['emp_petra']),
  group('cache-engine', 'Cache engine', 'Works on the cache server, with its advocate', [
    'emp_astrid',
    'emp_omar',
    'emp_felix',
    'emp_hana',
    'emp_kofi',
  ]),
  group('on-call', 'On-call', 'Answers for production', [
    'emp_anika',
    'emp_astrid',
    'emp_omar',
    'emp_june',
    'emp_felix',
  ]),
  group('deal-desk', 'Deal desk', 'Prices and signs enterprise deals', ['leadership', 'emp_dario', 'emp_noor']),
];

/** What one group or actor was given of the services' resources. */
export type Access = {
  /** The id of a group or an actor. */
  holder: string;
  /** Resource ids it reads and does not write. */
  reads?: readonly string[];
  /** Resource ids it reads and writes. */
  writes?: readonly string[];
};

export const ACCESS: readonly Access[] = [
  {
    holder: 'everyone',
    reads: [
      'directory:staff',
      'github:org:alienlabs',
      'github:repo:9001',
      'github:repo:9002',
      'github:repo:9003',
      'github:repo:9004',
      'slack:users',
      'slack:channel:C0ENGCACHE',
      'slack:channel:C0ENGAPP',
      'slack:channel:C0INCIDENTS',
      'slack:channel:C0CUSTOMERS',
      'crm:users',
      'crm:accounts',
    ],
    writes: ['graph', 'slack:channel:C0GENERAL', 'slack:channel:C0OFFSITE', 'crm:pipeline:pl_self_serve'],
  },
  {
    holder: 'leadership',
    reads: ['github:users', 'linear:users', 'linear:team:lt_eng', 'linear:team:lt_app', 'github:repo:9006'],
    writes: ['github:repo:9005', 'linear:team:lt_ops', 'linear:team:lt_sec', 'slack:channel:C0LEADERSHIP'],
  },
  {
    holder: 'engineering',
    reads: ['github:users', 'linear:users'],
    writes: [
      'github:repo:9002',
      'github:repo:9003',
      'github:repo:9004',
      'github:repo:9005',
      'linear:team:lt_eng',
      'linear:team:lt_app',
      'linear:team:lt_ops',
      'slack:channel:C0ENGAPP',
      'slack:channel:C0ENGCACHE',
    ],
  },
  {
    holder: 'product',
    reads: ['github:users', 'linear:users', 'linear:team:lt_eng'],
    writes: [
      'github:repo:9003',
      'github:repo:9004',
      'linear:team:lt_app',
      'linear:team:lt_ops',
      'slack:channel:C0ENGAPP',
    ],
  },
  {
    holder: 'go-to-market',
    reads: ['linear:users'],
    writes: ['linear:team:lt_ops', 'slack:channel:C0CUSTOMERS'],
  },
  { holder: 'people-operations', writes: ['directory:hr', 'slack:channel:C0LEADERSHIP'] },
  { holder: 'cache-engine', writes: ['github:repo:9001', 'linear:team:lt_eng', 'slack:channel:C0ENGCACHE'] },
  { holder: 'on-call', writes: ['github:repo:9006', 'slack:channel:C0INCIDENTS'] },
  {
    holder: 'deal-desk',
    writes: ['crm:pipeline:pl_enterprise', 'slack:channel:C0DEALNPINE', 'slack:channel:C0DEALMERID'],
  },
  // What one person was given alone.
  { holder: 'emp_kofi', reads: ['github:users'], writes: ['github:repo:9002'] },
  { holder: 'emp_lucia', writes: ['github:repo:9005', 'slack:channel:C0LEADERSHIP'] },
  { holder: 'emp_astrid', writes: ['linear:team:lt_sec', 'slack:channel:C0LEADERSHIP', 'slack:channel:C0DEALNPINE'] },
  { holder: 'emp_anika', writes: ['linear:team:lt_sec', 'slack:channel:C0DEALMERID'] },
  { holder: 'emp_june', writes: ['linear:team:lt_sec'] },
  { holder: 'emp_omar', writes: ['linear:team:lt_sec'] },
  { holder: 'emp_dario', writes: ['slack:channel:C0LEADERSHIP'] },
];
