//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import { Person } from '@dxos/types';

import { type Workspace } from '../workspace.ts';
import { type ServiceName, type Snapshot, SOURCES } from './snapshot.ts';
import { discordPeople, tableReader } from './sources.ts';

const PERSON = Type.getTypename(Person.Person);

/** The table of each service that holds its people. */
const TABLES: Readonly<Record<ServiceName, string>> = {
  hub: 'account',
  github: 'members',
  linear: 'users',
  discord: 'authors',
  posthog: 'persons',
};

/** How far one service agrees with the others on who its people are. */
export type PeopleOfService = {
  /** The name of the mount. */
  service: ServiceName;
  /** The persons the service gives. */
  persons: number;
  /** Those of them that another service gives as well. */
  matched: number;
  /** How many are shared with each other service, by the name of its mount. */
  shared: Readonly<Record<ServiceName, number>>;
};

/** For each service, the persons it gives and how many of them have a match in another. */
export const peopleOf = ({ objects }: Pick<Workspace, 'objects'>, snapshot: Snapshot): PeopleOfService[] => {
  const services: readonly ServiceName[] = ['hub', 'github', 'linear', 'discord', 'posthog'];
  // By the table of a service's own people: a row of keys says who a person is, and is not one.
  const known = objects
    .filter(({ typename }) => typename === PERSON)
    .map(
      ({ parts }) =>
        new Set(
          services.filter((service) =>
            parts.some(
              ({ origin }) => origin.kind === 'orm' && origin.mount === service && origin.table === TABLES[service],
            ),
          ),
        ),
    );
  const sharedWith = (service: ServiceName) => (other: ServiceName) =>
    other === service ? 0 : known.filter((by) => by.has(service) && by.has(other)).length;
  return services.map((service): PeopleOfService => {
    const count = sharedWith(service);
    return {
      service,
      persons:
        service === 'discord'
          ? discordPeople(snapshot).length
          : tableReader(snapshot)(SOURCES[service], TABLES[service]).length,
      matched: known.filter((by) => by.has(service) && by.size > 1).length,
      shared: {
        hub: count('hub'),
        github: count('github'),
        linear: count('linear'),
        discord: count('discord'),
        posthog: count('posthog'),
      },
    };
  });
};
