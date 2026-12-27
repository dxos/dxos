//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Filter, Obj } from '@dxos/echo';
import { type KnownEntity } from '@dxos/pipeline-rdf';
import { Organization, Person } from '@dxos/types';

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

/** A person or organization of the space: the id its facts are stored under, its object, and the names it goes by. */
export type Contact = { readonly id: string; readonly uri: string; readonly names: readonly string[] };

/** The contact that an object of the space is; one without a name goes by none. */
export const contactOf = (object: Person.Person | Organization.Organization): Contact => {
  const isPerson = Obj.instanceOf(Person.Person, object);
  const entity = isPerson ? personEntity(object) : organizationEntity(object);
  const uri = Obj.getURI(object);
  return {
    id: isPerson ? personId(object) : uri,
    uri,
    names: entity ? [entity.label, ...(entity.aliases ?? [])] : [],
  };
};

const isMember = (id: string | undefined): id is string => id?.startsWith('did:') ?? false;

const goesBy = ({ label, aliases = [] }: KnownEntity, name: string): boolean =>
  [label, ...aliases].some((known) => nameKey(known) === nameKey(name));

/**
 * Lists each member who speaks under the name of another member among `entities` by that name too. Extraction links a
 * name that two entities have to neither, so what one of them says of themselves is not stored under the other.
 */
export const withNamesakes = (entities: readonly KnownEntity[], speakers: readonly Speaker[]): readonly KnownEntity[] =>
  speakers.reduce((known, { author, agent }) => {
    if (!author || !isMember(agent)) {
      return known;
    }
    const self = known.find(({ iri }) => iri === agent);
    const hasNamesake = known.some((entity) => entity !== self && isMember(entity.iri) && goesBy(entity, author));
    if (!hasNamesake || (self && goesBy(self, author))) {
      return known;
    }
    // The contact's own name is kept: the text may use both.
    const named: KnownEntity = self
      ? { ...self, aliases: [...(self.aliases ?? []), author] }
      : { iri: agent, label: author, type: 'person' };
    return [...known.filter((entity) => entity !== self), named];
  }, entities);

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Matches the name as whole words, whatever its case and spacing. */
const nameMatcher = (name: string): RegExp => {
  const words = name.trim().split(/\s+/).map(escapeRegExp).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words}(?![\\p{L}\\p{M}\\p{N}])`, 'iu');
};

/** Finds which of these people and organizations a text names. */
export const entityFinder = (
  people: readonly Person.Person[],
  organizations: readonly Organization.Organization[],
): ((text: string) => KnownEntity[]) => {
  const entities = [...people.map(personEntity), ...organizations.map(organizationEntity)].flatMap((entity) =>
    entity ? [{ entity, matchers: [entity.label, ...(entity.aliases ?? [])].map(nameMatcher) }] : [],
  );
  return (text: string): KnownEntity[] =>
    entities.filter(({ matchers }) => matchers.some((matcher) => matcher.test(text))).map(({ entity }) => entity);
};

/**
 * Finds the space's people and organizations that a text names, so that a fact about one is stored under its object and
 * type. Only those are shown to the model, since an address book can hold thousands.
 */
export const makeEntityFinder = Effect.fnUntraced(function* (people: readonly Person.Person[]) {
  return entityFinder(people, yield* Database.query(Filter.type(Organization.Organization)).run);
});
