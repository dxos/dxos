//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Filter, Obj } from '@dxos/echo';
import { type KnownEntity } from '@dxos/pipeline-rdf';
import { Organization, type Person } from '@dxos/types';

import { type Speaker, isName, nameKey, nameOf, personId } from './speaker.ts';

const personEntity = (person: Person.Person): KnownEntity | undefined => {
  const label = nameOf(person);
  if (!label) {
    return undefined;
  }
  const aliases = [person.fullName, person.nickname].filter(isName).filter((name) => name !== label);
  return { iri: personId(person), label, type: 'person', ...(aliases.length > 0 ? { aliases } : {}) };
};

const organizationEntity = (organization: Organization.Organization): KnownEntity | undefined =>
  isName(organization.name) ? { iri: Obj.getURI(organization), label: organization.name, type: 'org' } : undefined;

const isMember = (id: string | undefined): id is string => id?.startsWith('did:') ?? false;

/**
 * Adds each member who shares a name with another member among `entities`. Extraction links a name that two entities
 * have to neither, so what one of them says of themselves is not stored under the other.
 */
export const withNamesakes = (entities: readonly KnownEntity[], speakers: readonly Speaker[]): KnownEntity[] => {
  const namesakes = speakers.flatMap(({ author, agent }): KnownEntity[] => {
    if (!author || !isMember(agent)) {
      return [];
    }
    const isNamesake = ({ iri, label, aliases = [] }: KnownEntity) =>
      isMember(iri) && iri !== agent && [label, ...aliases].some((name) => nameKey(name) === nameKey(author));
    return entities.some(isNamesake) ? [{ iri: agent, label: author, type: 'person' }] : [];
  });
  return [...new Map([...namesakes, ...entities].map((entity) => [entity.iri, entity])).values()];
};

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
