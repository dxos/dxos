//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';

import { type Client } from '@dxos/client';
import { Fact, MemoryQuery, type MemoryService } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';

/** All facts of a memory, or none where the query fails, so the surface never crashes on an unreachable memory. */
const readFacts = (memory: MemoryService.Service, query: MemoryQuery.FactQuery): Effect.Effect<readonly Fact.Fact[]> =>
  memory.query(MemoryQuery.facts(query)).pipe(Effect.orElseSucceed((): readonly Fact.Fact[] => []));

/**
 * Reads all facts from a memory once. Extracted as a plain async function so the read path is unit-testable without
 * provisioning the full capability/render stack.
 */
export const queryFacts = (
  memory: MemoryService.Service,
  query: MemoryQuery.FactQuery = {},
): Promise<readonly Fact.Fact[]> => EffectEx.runPromise(readFacts(memory, query));

/**
 * Reads all facts from a memory and hands them to `onFacts`, with nothing awaiting the read: the client's shutdown
 * interrupts a query still in flight, which must end quietly rather than as a rejection no one handles.
 */
export const refreshFacts = (
  memory: MemoryService.Service,
  onFacts: (facts: readonly Fact.Fact[]) => void,
  query: MemoryQuery.FactQuery = {},
): void => EffectEx.runDetached(readFacts(memory, query).pipe(Effect.map(onFacts)));

/**
 * Hands `onFacts` the facts of a space's memory, or only those of one `conversation`, now and whenever its store
 * applies a batch: the analysis pipeline writes, another device's writes arrive, or a reset clears it.
 */
export const subscribeFacts = (
  client: Client,
  { spaceId, conversation }: { spaceId: SpaceId; conversation?: string },
  onFacts: (facts: readonly Fact.Fact[]) => void,
): (() => void) => {
  // Counts the reads, so that one that ends after a later one, or after the unsubscribe, is dropped.
  let latest = 0;
  const refresh = () => {
    const read = ++latest;
    refreshFacts(
      client.memory(spaceId),
      (facts) => {
        if (read === latest) {
          onFacts(facts);
        }
      },
      conversation === undefined ? {} : { conversation: Fact.SourceUri.make(conversation) },
    );
  };

  refresh();
  const scope = Scope.makeUnsafe();
  void EffectEx.runPromise(client.rdf(spaceId).listen(refresh).pipe(Scope.provide(scope)));
  return () => {
    latest = -1;
    void EffectEx.runPromise(Scope.close(scope, Exit.void));
  };
};
