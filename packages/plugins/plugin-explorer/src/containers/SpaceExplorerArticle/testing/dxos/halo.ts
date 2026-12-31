//
// Copyright 2026 DXOS.org
//

// The groups of DXOS and what each was given. Who is in them comes from a file on the local disk, since the code names
// no person.

import { Type } from '@dxos/echo';
import { Principal } from '@dxos/permission';
import { Person } from '@dxos/types';

import { type Key, type Row, project } from '../mapping.ts';
import { titleOf } from '../view.ts';
import {
  type AccessEntry,
  type Actor,
  GRAPH,
  type Group,
  type Halo,
  type Resource,
  type WorkspaceObject,
} from '../workspace.ts';
import { HUB_ACCOUNTS } from './mounts.ts';
import { type GroupId, type GroupMembers, SOURCES } from './snapshot.ts';

const PERSON = Type.getTypename(Person.Person);

const GITHUB_SYNC = 'service-github-sync';

export const EVERYONE = 'everyone';

type GroupProps = Pick<Group, 'name' | 'description'>;

/** The groups whose members the file gives. */
export const GROUPS: Readonly<Record<GroupId, GroupProps>> = {
  'core-team': { name: 'Core team', description: 'Those who make DXOS.' },
  'hub-admins': { name: 'Hub admins', description: 'Those who look after the accounts of users.' },
  'community': { name: 'Community', description: 'Users who talk with the team in the open.' },
};

/** The order of the groups by what they are given, the most first. */
const GROUP_IDS: readonly GroupId[] = ['hub-admins', 'core-team', 'community'];

const resource = (id: string, name: string, system: string): Resource => ({ id, name, system });

/** What the services give access to, but for the teams of the issue tracker, which the snapshot names. */
const RESOURCES: readonly Resource[] = [
  resource(GRAPH, 'DXOS graph', GRAPH),
  resource('hub:people', 'People', 'hub'),
  resource(HUB_ACCOUNTS, 'Accounts and addresses', 'hub'),
  resource('hub:waitlist', 'Waitlist', 'hub'),
  resource('hub:codes', 'Invitation codes', 'hub'),
  resource('hub:plans', 'Plans', 'hub'),
  resource('github:org', 'Members and teams', 'github'),
  resource('github:repos:public', 'Public repositories', 'github'),
  resource('github:repos:private', 'Private repositories', 'github'),
  resource('github:npm', 'npm packages', 'github'),
  resource('linear:users', 'Linear members', 'linear'),
  resource('linear:projects', 'Projects and documents', 'linear'),
  resource('discord:users', 'Discord users', 'discord'),
  resource('discord:channels:public', 'Public channels', 'discord'),
  resource('discord:channels:private', 'Private channels', 'discord'),
  resource('posthog:project', 'Events and insights', 'posthog'),
  resource('posthog:persons', 'Use by person', 'posthog'),
  resource('posthog:feedback', 'Feedback', 'posthog'),
];

/** What anyone may read. The name the hub gives a person is among it, and the rest of the account is not. */
const PUBLIC = ['hub:people', 'github:repos:public', 'github:npm', 'discord:users', 'discord:channels:public'];

const accessOf = (teams: readonly Resource[]): AccessEntry[] => [
  { holder: EVERYONE, reads: PUBLIC },
  {
    holder: 'core-team',
    reads: ['hub:plans', 'github:org', 'linear:users', 'posthog:project', 'posthog:persons', 'posthog:feedback'],
    writes: [
      GRAPH,
      'github:repos:public',
      'github:repos:private',
      'github:npm',
      'linear:projects',
      ...teams.map(({ id }) => id),
      'discord:channels:public',
      'discord:channels:private',
    ],
  },
  { holder: 'hub-admins', writes: ['hub:people', HUB_ACCOUNTS, 'hub:waitlist', 'hub:codes', 'hub:plans'] },
  { holder: GITHUB_SYNC, reads: ['github:org', 'github:repos:public', 'github:repos:private', 'github:npm'] },
];

const textOf = ({ source, id }: Key): string => `${source} ${id}`;

export type HaloProps = {
  objects: readonly WorkspaceObject[];
  members: GroupMembers;
  /** The teams of the issue tracker. */
  teams: readonly Row[];
};

/** What HALO holds of DXOS: an actor is a person of the graph that the file puts in a group. */
export const haloOf = ({ objects, members: { groups }, teams }: HaloProps): Halo => {
  const people = new Map(
    objects
      .filter(({ typename }) => typename === PERSON)
      .flatMap((object) => object.parts.flatMap(({ keys }) => keys.map((key) => [textOf(key), object] as const))),
  );
  // A key that finds nobody is of someone who left the services, or a slip of the pen.
  const membersOf = (group: GroupId) => [
    ...new Set((groups[group] ?? []).flatMap((key) => people.get(textOf(key)) ?? [])),
  ];
  const actors = new Map<string, Actor>();
  for (const group of GROUP_IDS) {
    for (const object of membersOf(group)) {
      const projected = project(object);
      const did = object.parts.flatMap(({ keys }) => keys).find(({ source }) => source === SOURCES.hub)?.id;
      if (projected && !actors.has(object.id)) {
        actors.set(object.id, {
          id: object.id,
          name: titleOf(projected),
          kind: 'person',
          title: GROUPS[group].name,
          principal: Principal.identity(did ?? `did:halo:${object.id}`),
        });
      }
    }
  }
  const tracked = teams.map(({ id, key, name }) => resource(`linear:team:${id}`, `${key} · ${name}`, 'linear'));
  const group = (id: string, props: GroupProps, members: readonly string[]): Group => ({
    id,
    ...props,
    members,
    principal: Principal.make(`group://dxos.org/${id}`),
  });
  return {
    actors: [
      ...actors.values(),
      {
        id: GITHUB_SYNC,
        name: 'GitHub sync',
        kind: 'service',
        title: 'Keeps the GitHub mount fresh',
        principal: Principal.make('service://dxos.org/github-sync'),
      },
    ],
    groups: [
      group(EVERYONE, { name: 'Everyone', description: 'All who are in a group.' }, GROUP_IDS),
      ...GROUP_IDS.map((id) =>
        group(
          id,
          GROUPS[id],
          membersOf(id).map((object) => object.id),
        ),
      ),
    ],
    resources: [...RESOURCES, ...tracked],
    access: accessOf(tracked),
  };
};
