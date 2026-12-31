//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Obj, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Channel, Message, Organization, Person, PullRequest, Repo, Task } from '@dxos/types';

import { identify } from './identity.ts';
import { type Assembled, FIRST_PARTY, type Key, type Part, assemble } from './mapping.ts';
import { CRM_SOURCE, DIRECTORY_SOURCE, MOUNTS, SOURCES } from './mounts.ts';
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

/** The object types of the company ontology. */
export const OBJECT_TYPES: readonly Type.AnyEntity[] = [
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
];

/** The thirteen object types and the one relation between them. */
export const COMPANY_TYPES: readonly Type.AnyEntity[] = [...OBJECT_TYPES, AuthoredBy];

/** The mounts that feed each type, by typename: those that map a table to it and those that give it a facet. */
export const TYPE_MOUNTS: Readonly<Record<string, readonly string[]>> = Object.fromEntries(
  COMPANY_TYPES.map((type) => {
    const typename = Type.getTypename(type);
    return [
      typename,
      MOUNTS.filter(
        ({ types, facets = [] }) =>
          types.some((mapping) => mapping.typename === typename) ||
          types.some(({ relations = [] }) => relations.some((relation) => relation.typename === typename)) ||
          facets.some((mapping) => mapping.of === typename),
      ).map(({ name }) => name),
    ];
  }),
);

const MOUNT_LABELS = new Map(MOUNTS.map(({ name, label }) => [name, label]));

/** The most systems a badge names before it only counts them, so that it fits beside the type's name. */
const MAX_NAMED_SOURCES = 1;

/** The systems that feed each type, by typename, as a short label. */
export const SOURCE_BADGES: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(TYPE_MOUNTS).map(([typename, mounts]) => [
    typename,
    mounts.length > MAX_NAMED_SOURCES
      ? `${mounts.length} systems`
      : mounts.map((mount) => MOUNT_LABELS.get(mount) ?? mount).join(' + '),
  ]),
);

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
export const NATIVE: readonly Part[] = [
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
export const REVIEWED: readonly { typename: string; key: Key; on: string }[] = [
  { typename: PERSON, key: { source: DIRECTORY_SOURCE, id: 'emp_omar' }, on: '2026-11-18' },
];

/** An object of the company before anyone reads it: its parts, and the id it has in every reader's space. */
export type CompanyObject = Assembled & { id: Obj.ID };

/** The whole company, assembled once, so that a grant can name an object by id. */
export const COMPANY: readonly CompanyObject[] = await EffectEx.runPromise(
  Effect.forEach(assemble(SOURCES, NATIVE), (object) =>
    identify(object).pipe(Effect.map((id): CompanyObject => ({ ...object, id }))),
  ),
);

/** The object of a type that carries the key. */
export const findObject = (typename: string, { source, id }: Key): CompanyObject | undefined =>
  COMPANY.find(
    (object) =>
      object.typename === typename &&
      object.parts.some(({ keys }) => keys.some((key) => key.source === source && key.id === id)),
  );

export { FACETS, ReviewedAnnotation };
