//
// Copyright 2026 DXOS.org
//

import { Annotation, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Channel, Message, Organization, Person, PullRequest, Repo, Task } from '@dxos/types';

import { type AccessModel, buildAccess } from '../access.ts';
import { makeHandlers } from '../handlers.ts';
import { FIRST_PARTY, type Part } from '../mapping.ts';
import { type Mark, type Workspace, type WorkspaceDefinition, makeWorkspace } from '../workspace.ts';
import { HALO } from './access.ts';
import { CREDENTIALS, TODAY } from './credentials.ts';
import { CRM_SOURCE, DIRECTORY_SOURCE, SOURCES } from './mounts.ts';
import { OPERATIONS, SERVICES } from './operations.ts';
import {
  AccountRemarks,
  AuthoredBy,
  Contact,
  Deal,
  FACETS,
  Note,
  PersonRemarks,
  Pipeline,
  Project,
  ReviewedAnnotation,
  Team,
} from './types.ts';
import { VERBS } from './verbs.ts';

/** The thirteen object types and the one relation between them. */
export const COMPANY_TYPES: readonly Type.AnyEntity[] = [
  Person.Person,
  Team,
  Organization.Organization,
  Repo.Repo,
  Task.Task,
  PullRequest.PullRequest,
  Project,
  Channel.Channel,
  Message.Message,
  Contact,
  Pipeline,
  Deal,
  Note,
  AuthoredBy,
];

const PERSON = Type.getTypename(Person.Person);
const ORGANIZATION = Type.getTypename(Organization.Organization);

const native = (typename: string, part: Partial<Pick<Part, 'keys' | 'fields' | 'facets'>>): Part => ({
  typename,
  kind: 'native',
  origin: FIRST_PARTY,
  keys: [],
  fields: [],
  facets: [],
  relations: [],
  ...part,
});

/** The key by which a write made in the graph finds the object a mount gave. */
const anchor = (source: string, id: string) => [{ source, id, origin: FIRST_PARTY }];

const field = (path: string, value: unknown) => ({ path, value, origin: FIRST_PARTY });

const remarks = (facet: string, text: string, tags: readonly string[]) => ({
  facet,
  origin: FIRST_PARTY,
  fields: [field('text', text), field('tags', tags)],
});

/** What people wrote in the graph itself: remarks on objects the mounts gave, and two objects no system holds. */
const NATIVE: readonly Part[] = [
  native(PERSON, {
    keys: anchor(DIRECTORY_SOURCE, 'emp_omar'),
    facets: [remarks(PersonRemarks.id, 'Ask before changing the eviction policy; he wrote it.', ['cache', 'mentor'])],
  }),
  native(PERSON, {
    keys: anchor(DIRECTORY_SOURCE, 'emp_dario'),
    facets: [remarks(PersonRemarks.id, 'Owns the Northpine renewal.', ['renewals'])],
  }),
  native(ORGANIZATION, {
    keys: anchor(CRM_SOURCE, 'co_northpine'),
    fields: [field('status', 'active')],
    facets: [remarks(AccountRemarks.id, 'Reference customer; happy to take calls.', ['reference'])],
  }),
  native(Type.getTypename(Team), {
    fields: [field('name', 'Incident rota'), field('description', 'Who carries the pager this month.')],
  }),
  native(Type.getTypename(Task.Task), {
    fields: [
      field('title', 'Agree the on-call rota for the winter freeze'),
      field('status', 'todo'),
      {
        path: 'assignee.contact',
        value: undefined,
        ref: { typename: PERSON, source: DIRECTORY_SOURCE, id: 'emp_astrid' },
        optional: true,
        origin: FIRST_PARTY,
      },
    ],
  }),
];

/** Objects a person marked as looked over, which is an annotation of the graph and no facet. */
const REVIEWED: readonly Mark[] = [
  {
    typename: PERSON,
    key: { source: DIRECTORY_SOURCE, id: 'emp_omar' },
    annotate: (object) => Annotation.set(object, ReviewedAnnotation, '2026-11-18'),
  },
];

const DEFINITION: WorkspaceDefinition = {
  name: 'Alien Labs',
  icon: 'ph--planet--regular',
  today: TODAY,
  types: COMPANY_TYPES,
  facets: FACETS,
  services: SERVICES,
  sources: SOURCES,
  native: NATIVE,
  marks: REVIEWED,
  halo: HALO,
  credentials: CREDENTIALS,
  operations: OPERATIONS,
  verbs: VERBS,
  accepted: 'Accepted. The demo changes no data.',
};

/** Alien Labs, an invented company, from its five systems. */
export const ALIEN_LABS: Workspace = await EffectEx.runPromise(makeWorkspace(DEFINITION));

/** The operations of Alien Labs that people may choose from. */
export const COMPANY_OPERATIONS = makeHandlers(DEFINITION);

let loaded: Promise<AccessModel> | undefined;

/** The access model, built once: a grant's id is a hash, which takes a turn of the event loop to make. */
export const loadAccess = (): Promise<AccessModel> => (loaded ??= EffectEx.runPromise(buildAccess(ALIEN_LABS)));
