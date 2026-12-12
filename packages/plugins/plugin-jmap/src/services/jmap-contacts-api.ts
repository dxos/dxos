//
// Copyright 2026 DXOS.org
//

import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import type * as HttpClient from 'effect/http/HttpClient';
import * as Layer from 'effect/Layer';
import * as Predicate from 'effect/Predicate';

import { Jmap, JmapContacts } from '#apis';

import { JmapApiError } from '../errors.ts';
import { type JmapCredentials } from './jmap-credentials.ts';

type Requirements = HttpClient.HttpClient | JmapCredentials;

/**
 * Swappable JMAP Contacts surface, the contacts peer of `JmapMailApi`: `Live` bakes in the HTTP client
 * and credentials so the methods carry no requirements, and a test provides {@link JmapContactsApi.mock}.
 */
export interface JmapContactsApiService {
  readonly getSession: Effect.Effect<Jmap.Session, JmapApiError>;
  readonly addressBookGet: (
    target: JmapContacts.Target,
  ) => Effect.Effect<JmapContacts.AddressBookGetResult, JmapApiError>;
  readonly contactCardQuery: (
    target: JmapContacts.Target,
    options?: { addressBookId?: string; position?: number; limit?: number },
  ) => Effect.Effect<Jmap.QueryResult, JmapApiError>;
  readonly contactCardGet: (
    target: JmapContacts.Target,
    ids: readonly string[],
  ) => Effect.Effect<JmapContacts.ContactCardGetResult, JmapApiError>;
  readonly contactCardChanges: (
    target: JmapContacts.Target,
    sinceState: string,
    maxChanges?: number,
  ) => Effect.Effect<Jmap.ChangesResult, JmapApiError>;
}

/** In-memory contacts a {@link JmapContactsApi.mock} serves. */
export interface ContactsDataset {
  readonly session: Jmap.Session;
  readonly addressBooks: readonly JmapContacts.AddressBook[];
  /** Cards as they stand at {@link state}. */
  readonly cards: readonly JmapContacts.ContactCard[];
  /** Current `ContactCard/get` state; absent means no delta support. */
  readonly state?: string;
  /** Ordered `ContactCard/changes` steps chaining `sinceState` → `newState`. */
  readonly changeLog?: readonly ContactsChangeStep[];
}

export interface ContactsChangeStep {
  readonly sinceState: string;
  readonly newState: string;
  readonly created?: readonly string[];
  readonly updated?: readonly string[];
  readonly destroyed?: readonly string[];
}

export class JmapContactsApi extends Context.Service<JmapContactsApi, JmapContactsApiService>()(
  '@dxos/plugin-jmap/JmapContactsApi',
) {
  /** Live layer backed by the JMAP HTTP client; needs an `HttpClient` and `JmapCredentials`. */
  static readonly Live: Layer.Layer<JmapContactsApi, never, Requirements> = Layer.effect(
    JmapContactsApi,
    Effect.gen(function* () {
      const context = yield* Effect.context<Requirements>();
      return JmapContactsApi.of({
        getSession: Effect.provide(Jmap.getSession, context),
        addressBookGet: (target) => Effect.provide(JmapContacts.addressBookGet(target), context),
        contactCardQuery: (target, options) => Effect.provide(JmapContacts.contactCardQuery(target, options), context),
        contactCardGet: (target, ids) => Effect.provide(JmapContacts.contactCardGet(target, ids), context),
        contactCardChanges: (target, sinceState, maxChanges) =>
          Effect.provide(JmapContacts.contactCardChanges(target, sinceState, maxChanges), context),
      });
    }),
  );

  /**
   * Zero-dependency mock backed by a {@link ContactsDataset}. `contactCardQuery` honours the
   * address-book filter and paging; `contactCardChanges` chains the change log, honouring
   * `maxChanges`, and fails with `cannotCalculateChanges` for a state it cannot chain from.
   */
  static readonly mock = (dataset: ContactsDataset): Layer.Layer<JmapContactsApi> => {
    const byId = new Map(dataset.cards.map((card) => [card.id, card]));
    return Layer.succeed(
      JmapContactsApi,
      JmapContactsApi.of({
        getSession: Effect.succeed(dataset.session),
        addressBookGet: () => Effect.succeed({ list: dataset.addressBooks, state: 'ab-state' }),
        contactCardQuery: (_target, options = {}) =>
          Effect.sync(() => {
            const matching = dataset.cards.filter(
              (card) => !options.addressBookId || card.addressBookIds?.[options.addressBookId],
            );
            const position = options.position ?? 0;
            const limit = options.limit ?? matching.length;
            return {
              position,
              total: matching.length,
              ids: matching.slice(position, position + limit).map((card) => card.id),
            };
          }),
        contactCardGet: (_target, ids) =>
          Effect.sync(() => ({
            list: ids.map((id) => byId.get(id)).filter(Predicate.isNotUndefined),
            notFound: ids.filter((id) => !byId.has(id)),
            ...(dataset.state ? { state: dataset.state } : {}),
          })),
        contactCardChanges: (_target, sinceState, maxChanges) =>
          Effect.gen(function* () {
            const latest = dataset.state ?? sinceState;
            const created: string[] = [];
            const updated: string[] = [];
            const destroyed: string[] = [];
            let chain = sinceState;
            let hasMoreChanges = false;
            for (const step of dataset.changeLog ?? []) {
              if (step.sinceState !== chain) {
                continue;
              }
              const size = (step.created?.length ?? 0) + (step.updated?.length ?? 0) + (step.destroyed?.length ?? 0);
              if (
                maxChanges !== undefined &&
                chain !== sinceState &&
                created.length + updated.length + destroyed.length + size > maxChanges
              ) {
                hasMoreChanges = true;
                break;
              }
              created.push(...(step.created ?? []));
              updated.push(...(step.updated ?? []));
              destroyed.push(...(step.destroyed ?? []));
              chain = step.newState;
            }
            if (!hasMoreChanges && chain !== latest) {
              return yield* Effect.fail(
                new JmapApiError(undefined, 'Cannot calculate changes', 'cannotCalculateChanges'),
              );
            }
            return { oldState: sinceState, newState: chain, hasMoreChanges, created, updated, destroyed };
          }),
      }),
    );
  };
}
