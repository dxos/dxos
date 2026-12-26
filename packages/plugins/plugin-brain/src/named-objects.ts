//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { type Client } from '@dxos/client';
import { Database, Filter, Obj, Query } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type Contact, Profile, contactOf } from '@dxos/pipeline-conversation';
import { Channel, Message, Organization, Person, type Thread } from '@dxos/types';
import { type NamedObject } from '@dxos/ui-editor';

import { subscribeFacts } from './space-facts.ts';

/** The contacts that `facts` are about. */
export const namedObjects = (facts: readonly Fact.Fact[], contacts: readonly Contact[]): readonly NamedObject[] => {
  const about = new Set<string>(
    facts.flatMap(({ assertion: { subject, object } }) =>
      [subject, object].flatMap((term) => (term.kind === 'entity' ? [term.entity] : [])),
    ),
  );
  return (
    contacts
      .filter(({ id }) => about.has(id))
      .map(({ uri, names }) => ({ uri, names }))
      // A fixed order, as contacts are read in any.
      .sort((left, right) => left.uri.localeCompare(right.uri))
  );
};

/**
 * Hands `onObjects` the contacts that the facts read from a chat's present messages are about, now and whenever a
 * fact, a contact or a message's deletion changes them.
 */
export const subscribeNamedObjects = (
  client: Client,
  chat: Channel.Channel | Thread.Thread,
  onObjects: (objects: readonly NamedObject[]) => void,
): (() => void) => {
  const db = Obj.getDatabase(chat);
  if (!db) {
    return () => {};
  }

  let cancelled = false;
  let facts: readonly Fact.Fact[] | undefined;
  let deleted = new Set<string>();
  // The contacts shown, each with its unsubscribe: a query does not report a new name.
  const watched = new Map<string, () => void>();
  // Kept from each query's callback, as a query that has stopped with the client throws when it is read.
  let people: readonly Person.Person[] = [];
  let organizations: readonly Organization.Organization[] = [];

  const update = () => {
    if (cancelled || !facts) {
      return;
    }
    const contacts = new Map([...people, ...organizations].map((object) => [contactOf(object), object] as const));
    // A deleted message's facts leave the memory on the routine's next run; until then they are only hidden.
    const present = facts.filter(({ attribution }) => !deleted.has(attribution.source));
    const objects = namedObjects(present, [...contacts.keys()]);
    const shown = new Set(objects.map(({ uri }) => uri));
    for (const [uri, unwatch] of watched) {
      if (!shown.has(uri)) {
        unwatch();
        watched.delete(uri);
      }
    }
    for (const [{ uri }, object] of contacts) {
      if (shown.has(uri) && !watched.has(uri)) {
        watched.set(uri, Obj.subscribe(object, update));
      }
    }
    onObjects(objects);
  };

  const unsubscribes = [
    subscribeFacts(client, { spaceId: db.spaceId, conversation: Profile.uriOf(chat) }, (next) => {
      facts = next;
      update();
    }),
    db.query(Filter.type(Person.Person)).subscribe(
      ({ results }) => {
        people = results;
        update();
      },
      { fire: true },
    ),
    db.query(Filter.type(Organization.Organization)).subscribe(
      ({ results }) => {
        organizations = results;
        update();
      },
      { fire: true },
    ),
  ];

  const feedRef = Channel.instanceOf(chat) ? chat.backend.config : chat.feed;
  EffectEx.runDetached(
    Database.load(feedRef).pipe(
      Effect.map(() => {
        const feed = Channel.instanceOf(chat) ? Channel.getFeed(chat) : chat.feed.target;
        if (cancelled || !feed) {
          return;
        }
        const query = Query.select(Filter.type(Message.Message)).from(feed).options({ deleted: 'only' });
        unsubscribes.push(
          db.query(query).subscribe(
            ({ results }) => {
              deleted = new Set(results.map(({ id }) => Profile.uriOf(chat, id)));
              update();
            },
            { fire: true },
          ),
        );
      }),
      // A chat whose feed is not here has no deletion to follow.
      Effect.ignore,
    ),
  );

  return () => {
    cancelled = true;
    [...unsubscribes, ...watched.values()].forEach((unsubscribe) => unsubscribe());
    watched.clear();
  };
};
