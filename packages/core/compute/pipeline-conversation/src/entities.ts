//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Filter, Obj } from '@dxos/echo';
import { type KnownEntity } from '@dxos/pipeline-rdf';
import { Organization, type Person } from '@dxos/types';

import { nameOf, personId } from './speaker.ts';

const isName = (name: string | undefined): name is string => name !== undefined && name.trim().length > 0;

const personEntity = (person: Person.Person): KnownEntity | undefined => {
  const label = nameOf(person);
  if (!isName(label)) {
    return undefined;
  }
  const aliases = [person.fullName, person.nickname].filter(isName).filter((name) => name !== label);
  return { iri: personId(person), label, type: 'person', ...(aliases.length > 0 ? { aliases } : {}) };
};

const organizationEntity = (organization: Organization.Organization): KnownEntity | undefined =>
  isName(organization.name) ? { iri: Obj.getURI(organization), label: organization.name, type: 'org' } : undefined;

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches the name as whole words, whatever its case and spacing. */
const nameMatcher = (name: string): RegExp => {
  const words = name.trim().split(/\s+/).map(escapeRegExp).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words}(?![\\p{L}\\p{M}\\p{N}])`, 'iu');
};

/**
 * Finds the space's people and organizations that a text names, so that a fact about one is stored under its object and
 * type. Only those are shown to the model, since an address book can hold thousands.
 */
export const makeEntityFinder = Effect.fnUntraced(function* (people: readonly Person.Person[]) {
  const organizations = yield* Database.query(Filter.type(Organization.Organization)).run;
  const entities = [...people.map(personEntity), ...organizations.map(organizationEntity)].flatMap((entity) =>
    entity ? [{ entity, matchers: [entity.label, ...(entity.aliases ?? [])].map(nameMatcher) }] : [],
  );
  return (text: string): KnownEntity[] =>
    entities.filter(({ matchers }) => matchers.some((matcher) => matcher.test(text))).map(({ entity }) => entity);
});
