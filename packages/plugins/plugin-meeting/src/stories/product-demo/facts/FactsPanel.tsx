//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import React, { useEffect, useState } from 'react';

import { Fact, MemoryQuery } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';
import { useClient } from '@dxos/react-client';

//
// A read-only list of the facts in a space's memory. plugin-brain has the app's surface for them (`FactsCompanion`),
// which plugin-meeting does not depend on; this reads the same store the same way: `client.memory(space)` queried for
// every fact, again whenever the space's RDF store applies a batch.
//

/** The facts of a space's memory, oldest first, kept current as the store is written. */
const useFacts = (spaceId: SpaceId): readonly Fact.Fact[] => {
  const client = useClient();
  const [facts, setFacts] = useState<readonly Fact.Fact[]>([]);
  useEffect(() => {
    let cancelled = false;
    const refresh = () =>
      EffectEx.runDetached(
        client
          .memory(spaceId)
          .query(MemoryQuery.facts())
          .pipe(
            // An unreachable memory reads as empty rather than failing the story's render.
            Effect.orElseSucceed((): readonly Fact.Fact[] => []),
            Effect.map((result) => {
              if (!cancelled) {
                setFacts(result.toSorted((left, right) => left.recordedAt.localeCompare(right.recordedAt)));
              }
            }),
          ),
      );
    refresh();
    const scope = Scope.makeUnsafe();
    void EffectEx.runPromise(client.rdf(spaceId).listen(refresh).pipe(Scope.provide(scope)));
    return () => {
      cancelled = true;
      void EffectEx.runPromise(Scope.close(scope, Exit.void));
    };
  }, [client, spaceId]);
  return facts;
};

/** Whether a term's entity is an object of the space rather than a name local to the line that said it. */
const isLinked = (term: Fact.Term): boolean => term.kind === 'entity' && /^(dxn:|echo:)/.test(term.entity);

const TermView = ({ term }: { term: Fact.Term }) => (
  <span
    className={isLinked(term) ? 'font-medium text-accent-text' : 'font-medium'}
    title={Fact.termValue(term)}
    data-linked={isLinked(term)}
  >
    {Fact.termText(term)}
  </span>
);

export type FactsPanelProps = { spaceId: SpaceId };

/** The story's right panel: each fact as subject, predicate, object, with who said it and the line it was read from. */
export const FactsPanel = ({ spaceId }: FactsPanelProps) => {
  const facts = useFacts(spaceId);
  return (
    <div className='flex min-h-0 min-w-0 flex-col' data-testid='product-demo.facts' data-count={facts.length}>
      <div
        className='shrink-0 border-b border-separator px-3 py-1 text-xs font-medium text-description'
        data-testid='product-demo.facts.label'
      >
        Memory: {facts.length} {facts.length === 1 ? 'fact' : 'facts'} extracted from the transcript
      </div>
      <ul className='dx-grow divide-y divide-separator overflow-y-auto'>
        {facts.map((fact) => (
          <li key={fact.id} className='flex flex-col gap-1 px-3 py-2 text-sm' data-testid='product-demo.fact'>
            <div className='flex flex-wrap items-baseline gap-x-2'>
              {fact.factuality.polarity === '-' && <span className='text-xs text-error-text'>not</span>}
              <TermView term={fact.assertion.subject} />
              <span className='text-description'>{fact.assertion.predicate}</span>
              <TermView term={fact.assertion.object} />
            </div>
            <div className='text-xs text-description'>
              {fact.attribution.agentLabel ?? fact.attribution.agent ?? 'unknown'}
              {fact.assertion.quote && `: “${fact.assertion.quote}”`}
            </div>
          </li>
        ))}
        {facts.length === 0 && (
          <li className='px-3 py-2 text-sm text-description'>No facts yet. Play the call to extract them.</li>
        )}
      </ul>
    </div>
  );
};
