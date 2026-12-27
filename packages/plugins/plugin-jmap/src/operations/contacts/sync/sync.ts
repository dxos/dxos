//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Progress from '@dxos/app-toolkit/Progress';
import type * as Trace from '@dxos/compute/Trace';
import { Database, Filter, Obj, Query } from '@dxos/echo';
import { type IdentityIndex, buildIdentityIndex } from '@dxos/extractor';
import * as InboxResolver from '@dxos/extractor-lib';
import { Cursor } from '@dxos/link';
import { log } from '@dxos/log';
import { Person } from '@dxos/types';

import { type JmapContacts } from '#apis';
import { JmapContactsApi } from '#services';

import { JMAP_DOMAIN } from '../../../constants.ts';
import { JmapApiError, type JmapCapabilityMissingError } from '../../../errors.ts';
import { type MappedPerson, mapContactCard } from '../mapper.ts';
import { contactsTarget } from '../target.ts';

const COMMIT_PAGE_SIZE = 10;
const QUERY_PAGE = 256;
const GET_BATCH = 100;
const MAX_CHANGES = 256;

type Upsert = { readonly cardId: string; readonly props: MappedPerson };

const updatedMs = (card: JmapContacts.ContactCard): number => {
  const parsed = card.updated ? Date.parse(card.updated) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The cards an address book holds now, and the state a later delta resumes from. */
const listAll = (target: JmapContacts.Target, addressBookId: string) =>
  Effect.gen(function* () {
    const api = yield* JmapContactsApi;
    // State first: a change landing between it and the query is replayed by the next delta.
    const { state } = yield* api.contactCardGet(target, []);
    const ids: string[] = [];
    for (let position = 0; ; position += QUERY_PAGE) {
      const page = yield* api.contactCardQuery(target, { addressBookId, position, limit: QUERY_PAGE });
      ids.push(...page.ids);
      if (page.ids.length < QUERY_PAGE) {
        break;
      }
    }
    const cards = yield* getCards(target, ids);
    return { cards, removed: [], state };
  });

const getCards = (target: JmapContacts.Target, ids: readonly string[]) =>
  Effect.gen(function* () {
    const api = yield* JmapContactsApi;
    const cards: JmapContacts.ContactCard[] = [];
    for (let index = 0; index < ids.length; index += GET_BATCH) {
      const { list } = yield* api.contactCardGet(target, ids.slice(index, index + GET_BATCH));
      cards.push(...list);
    }
    return cards;
  });

/**
 * The account-wide card delta since `sinceState`, narrowed to one address book: changed cards still
 * in it, and the ids of cards destroyed or moved out of it. Undefined when the server can no longer
 * compute the delta (`cannotCalculateChanges`), the cue to list the address book again.
 */
const listChanges = (target: JmapContacts.Target, addressBookId: string, sinceState: string) =>
  Effect.gen(function* () {
    const api = yield* JmapContactsApi;
    const touched = new Set<string>();
    const destroyed = new Set<string>();
    let state = sinceState;
    for (;;) {
      const changes = yield* api.contactCardChanges(target, state, MAX_CHANGES);
      for (const id of [...changes.created, ...changes.updated]) {
        touched.add(id);
        destroyed.delete(id);
      }
      for (const id of changes.destroyed) {
        destroyed.add(id);
        touched.delete(id);
      }
      state = changes.newState;
      if (!changes.hasMoreChanges) {
        break;
      }
    }
    const fetched = yield* getCards(target, [...touched]);
    const cards = fetched.filter((card) => card.addressBookIds?.[addressBookId]);
    const moved = fetched.filter((card) => !card.addressBookIds?.[addressBookId]).map((card) => card.id);
    return { cards, removed: [...destroyed, ...moved], state };
  }).pipe(
    Effect.catchIf(
      (error: JmapApiError | JmapCapabilityMissingError) =>
        error instanceof JmapApiError && error.type === 'cannotCalculateChanges',
      () => Effect.succeed(undefined),
    ),
  );

/**
 * Finds the Person a card already is — by its card id, then by any of its emails through the shared
 * identity index (so a Person mail sync made is not duplicated) — and merges the card into it, or
 * creates one. Returns `true` when a Person was created. Mirrors the Google contacts upsert.
 */
const upsertPerson =
  (index: IdentityIndex) =>
  ({ cardId, props }: Upsert) =>
    Effect.gen(function* () {
      const keyed = yield* Database.query(
        Query.select(Filter.foreignKeys(Person.Person, [{ source: JMAP_DOMAIN, id: cardId }])),
      ).run;
      let person: Person.Person | undefined = keyed[0];
      if (!person) {
        for (const { value } of props.emails ?? []) {
          person = index.lookup(Person.Person, { email: value });
          if (person) {
            break;
          }
        }
      }
      if (!person) {
        const created = yield* Database.add(Person.make(props));
        index.register(created);
        return true;
      }
      Obj.update(person, (person) => {
        InboxResolver.personIdentitySpec.merge(person, Person.make(props));
        if (!Obj.getKeys(person, JMAP_DOMAIN).some((key) => key.id === cardId)) {
          Obj.getMeta(person).keys.push({ source: JMAP_DOMAIN, id: cardId });
        }
      });
      return false;
    });

/**
 * Unlinks a removed card from its Person rather than deleting the Person: it may be referenced by
 * mail and events, and holds what other sources contributed.
 */
const unlinkCard = (cardId: string) =>
  Effect.gen(function* () {
    const people = yield* Database.query(
      Query.select(Filter.foreignKeys(Person.Person, [{ source: JMAP_DOMAIN, id: cardId }])),
    ).run;
    for (const person of people) {
      Obj.update(person, (person) => {
        const keep = Obj.getKeys(person, JMAP_DOMAIN).filter((key) => key.id !== cardId);
        Obj.deleteKeys(person, JMAP_DOMAIN);
        Obj.getMeta(person).keys.push(...keep);
      });
    }
    return people.length;
  });

/**
 * Syncs one bound address book into `Person` objects: the full listing on the first run (or when the
 * server can no longer compute a delta), the `ContactCard/changes` delta afterwards. The state token
 * is stored only once every card is written, so a crash replays the same delta.
 */
export const syncAddressBook = (
  binding: Cursor.ExternalCursor,
): Effect.Effect<
  { upserted: number },
  JmapApiError | JmapCapabilityMissingError,
  Database.Service | JmapContactsApi | Trace.TraceService
> =>
  Effect.gen(function* () {
    const db = Obj.getDatabase(binding);
    const addressBookId = binding.spec.externalId;
    if (!db || !addressBookId) {
      log.warn('address-book binding skipped', { binding: binding.id, hasDb: !!db, addressBookId });
      return { upserted: 0 };
    }

    const target = yield* contactsTarget;
    const storedToken = Cursor.readToken(binding);
    const delta = storedToken ? yield* listChanges(target, addressBookId, storedToken) : undefined;
    const { cards, removed, state } = delta ?? (yield* listAll(target, addressBookId));
    log('syncing jmap address book', {
      addressBookId,
      mode: delta ? 'delta' : 'full',
      cards: cards.length,
      removed: removed.length,
    });

    const units = cards.flatMap((card): Cursor.UpsertUnit<Upsert>[] => {
      const props = mapContactCard(card);
      return props ? [{ item: { cardId: card.id, props }, foreignId: card.id, key: updatedMs(card) }] : [];
    });

    const label = binding.spec.label;
    const stats: Cursor.Stats = { newMessages: 0 };
    yield* Progress.withReporter(
      { key: Progress.createSyncKey(binding), label: label ? `Syncing ${label}` : 'Syncing contacts' },
      (reporter) =>
        Effect.gen(function* () {
          reporter.total(units.length);
          const index = yield* buildIdentityIndex(db, InboxResolver.identitySpecs);
          const write = Cursor.upsertCommit(upsertPerson(index));
          for (let offset = 0; offset < units.length; offset += COMMIT_PAGE_SIZE) {
            const page = units.slice(offset, offset + COMMIT_PAGE_SIZE);
            yield* write(page);
            reporter.advance(page.length);
          }
          for (const cardId of removed) {
            yield* unlinkCard(cardId);
          }
        }).pipe(
          Effect.provide(
            Cursor.layer({
              cursor: binding,
              foreignKeySource: JMAP_DOMAIN,
              maxKey: Cursor.parseKey(binding.max),
              stats,
            }),
          ),
        ),
    );

    if (state) {
      Cursor.writeSyncState(binding, { token: state });
    }
    yield* Database.flush({ indexes: true });
    log('jmap address book sync complete', { addressBookId, upserted: stats.newMessages, removed: removed.length });
    return { upserted: stats.newMessages };
  });
