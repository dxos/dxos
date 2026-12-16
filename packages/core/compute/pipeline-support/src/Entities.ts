//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { Database, Filter, Obj } from '@dxos/echo';
import { buildContactGraph, getIdentityIndex } from '@dxos/extractor-lib';
import { Organization, Person } from '@dxos/types';

import { StageError } from './errors.ts';
import type * as Support from './Support.ts';

/** The sender's objects in the space, and which of them a call made. */
export type Result = {
  /** URI of the sender's Person. */
  readonly person?: string;
  /** URI of the sender's Organization; absent for a free-mail address or a sender with no address. */
  readonly organization?: string;
  /** Labels of the objects this call made. */
  readonly created: readonly string[];
  /** Labels of the objects that already existed. */
  readonly matched: readonly string[];
};

const label = (object: Obj.Unknown): string => Obj.getLabel(object) ?? object.id;

const flush = (db: Database.Database) =>
  Effect.tryPromise({
    try: () => db.flush({ indexes: true }),
    catch: (cause) => new StageError({ message: 'Could not index the new people and organizations.', cause }),
  });

/**
 * Matches a sender against the space's people and organizations, creating whichever is missing. A sender with an
 * address is matched by the shared identity rules (a Person by email, an Organization by the address's domain); one
 * with only a name, as a Discord author has, is matched to the Person of that name.
 */
export const extract = ({ sender }: { sender: Support.Sender }): Effect.Effect<Result, StageError, Database.Service> =>
  Effect.gen(function* () {
    const { db } = yield* Database.Service;
    const { email, name } = sender;
    if (!email) {
      if (!name) {
        return yield* Effect.fail(new StageError({ message: 'The message has no sender.' }));
      }
      const people = yield* Effect.tryPromise({
        try: () => db.query(Filter.type(Person.Person)).run(),
        catch: (cause) => new StageError({ message: 'Could not list the people.', cause }),
      });
      const known = people.find((person) => person.fullName === name);
      if (known) {
        return { person: Obj.getURI(known), created: [], matched: [label(known)] };
      }
      const person = db.add(Obj.make(Person.Person, { fullName: name }));
      yield* flush(db);
      return { person: Obj.getURI(person), created: [label(person)], matched: [] };
    }

    // Re-seeded on every call so a Person or Organization an earlier message created is matched, not made twice.
    const index = yield* getIdentityIndex(db, { refresh: true });
    const knownPerson = index.lookup(Person.Person, { email });
    const knownOrganization = index.lookup(Organization.Organization, { email });

    const { contact, organization } = yield* buildContactGraph({ email, name }, db);
    const created = [organization, contact].filter((object) => object !== undefined);
    for (const object of created) {
      db.add(object);
    }
    if (created.length > 0) {
      // Indexed now, so the next message from the same sender or organization matches what this one made.
      yield* flush(db);
    }

    const person = contact ?? knownPerson;
    const employer = organization ?? knownOrganization;
    const matched = [contact ? undefined : knownPerson, organization ? undefined : knownOrganization].filter(
      (object) => object !== undefined,
    );
    return {
      person: person && Obj.getURI(person),
      organization: employer && Obj.getURI(employer),
      created: created.map(label),
      matched: matched.map(label),
    };
  });
