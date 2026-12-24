//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Filter, Obj } from '@dxos/echo';
import { type ExtractDocument } from '@dxos/pipeline-rdf';
import { type Message, Person } from '@dxos/types';

/** Who said a message, as extraction takes it: the name the model reads and the id the facts are stored under. */
export type Speaker = Pick<ExtractDocument, 'author' | 'agent'>;

const nameKey = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ');

const nameOf = (person: Person.Person): string | undefined =>
  person.preferredName ?? person.fullName ?? person.nickname;

/** A member is known by their DID in every conversation; anyone else by their contact. */
const personSpeaker = (person: Person.Person, name?: string): Speaker => ({
  author: nameOf(person) ?? name ?? 'unknown',
  agent: person.identities?.find(({ value }) => value.startsWith('did:'))?.value ?? Obj.getURI(person),
});

/**
 * Resolves senders against the space's people: the sender's contact, else their identity, else the one person with that
 * email, else the one person with that exact name. Two people who share an email or a name match neither, and an
 * unresolved sender stays a name.
 */
export const makeResolver = Effect.fnUntraced(function* () {
  const people = yield* Database.query(Filter.type(Person.Person)).run;
  const only = (matches: Person.Person[]): Person.Person | undefined => (matches.length === 1 ? matches[0] : undefined);

  return Effect.fnUntraced(function* (message: Message.Message) {
    const { contact, identityDid, email, name } = message.sender;
    const person = contact ? yield* Database.load(contact).pipe(Effect.orElseSucceed(() => undefined)) : undefined;
    if (person) {
      return personSpeaker(person, name);
    }
    if (identityDid) {
      const member = only(people.filter(({ identities }) => identities?.some(({ value }) => value === identityDid)));
      return { author: name ?? (member && nameOf(member)) ?? `Member ${identityDid.slice(-6)}`, agent: identityDid };
    }
    const match =
      (email &&
        only(
          people.filter(({ emails }) => emails?.some(({ value }) => value.toLowerCase() === email.toLowerCase())),
        )) ||
      (name && only(people.filter((person) => nameKey(person.fullName ?? '') === nameKey(name))));
    if (match) {
      return personSpeaker(match, name);
    }
    return {
      author: name ?? email ?? 'unknown',
      ...(email ? { agent: `mailto:${email.toLowerCase()}` } : {}),
    } satisfies Speaker;
  });
});
