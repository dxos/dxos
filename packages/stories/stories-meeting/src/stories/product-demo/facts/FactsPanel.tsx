//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Scope from 'effect/Scope';
import React, { useEffect, useMemo, useState } from 'react';

import { Fact, MemoryQuery } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type SpaceId } from '@dxos/keys';
import { useClient } from '@dxos/react-client';
import { FactViewer } from '@dxos/react-ui-rdf';
import type * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';

import { type DemoCellSpec, type Scene, storyCell } from '../harness.ts';

//
// The facts in a space's memory, in the app's own viewer for them (`FactViewer`, which plugin-brain's `FactsCompanion`
// renders). That companion reads the active space through plugin-brain; this reads the same store the same way,
// `client.memory(space)` queried for every fact, again whenever the space's RDF store applies a batch.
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

/** Whether a fact names an object of the space, as subject or object. */
const namesObject = ({ assertion }: Fact.Fact): boolean => isLinked(assertion.subject) || isLinked(assertion.object);

/**
 * The story's right cell: the memory's facts in `FactViewer`. The viewer draws only the rows in view and marks none
 * of them, so the counts the autocue flow waits on are on this element.
 */
const FactsCell = ({ space }: ModuleContainer.ResolvedCellProps) => {
  const facts = useFacts(space.id);
  // The viewer takes an array it may hold on to, so it is given its own.
  const shown = useMemo(() => [...facts], [facts]);
  return (
    <div
      className='dx-cover'
      data-testid='product-demo.facts'
      data-count={facts.length}
      data-linked={facts.filter(namesObject).length}
    >
      <FactViewer.Root facts={shown} />
    </div>
  );
};

/** The cell of the space's memory. */
export const factsCell = (scene: Scene): DemoCellSpec => storyCell(scene, `${scene.space.id}#facts`, FactsCell);
