//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { DSL } from '@dxos/diagram';
import { Fact, Pipeline } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type FactStoreApi } from '@dxos/pipeline-rdf';
import { type Scene } from '@dxos/scene';

import { pipelineScene } from './pipeline-diagram.ts';

/** Every run state the store records, newest first; none when the store cannot be read. */
export const readPipelines = (store: FactStoreApi): Promise<Pipeline.State[]> =>
  EffectEx.runPromise(
    store.rows(Pipeline.SPARQL).pipe(
      Effect.map((rows) =>
        Pipeline.fromValues(rows.flatMap(({ state }) => (state ? [state.value] : []))).sort((left, right) =>
          (right.startedAt ?? '').localeCompare(left.startedAt ?? ''),
        ),
      ),
      Effect.orElseSucceed((): Pipeline.State[] => []),
    ),
  );

/** The state of `conversation`'s runs; without one, the newest run that is not of a conversation, else the newest. */
export const selectPipeline = (states: readonly Pipeline.State[], conversation?: string): Pipeline.State | undefined =>
  conversation === undefined
    ? (states.find(({ id }) => id === undefined) ?? states[0])
    : states.find(({ id }) => id === conversation);

/** What a name can be; other subjects and objects are phrases rather than names. */
const NAMED = ['person', 'org', 'place', 'event'] as const;
export type NamedKind = (typeof NAMED)[number];

export type NamedEntity = {
  readonly id: string;
  readonly label: string;
  readonly kind: NamedKind;
  /** Whether it is one of the space's contacts rather than a name only the text gives. */
  readonly linked: boolean;
  readonly facts: number;
};

/** The people, organizations, places and events `facts` are about, by kind and then the most mentioned first. */
export const namedEntities = (facts: readonly Fact.Fact[]): NamedEntity[] => {
  const found = new Map<string, NamedEntity>();
  for (const { assertion } of facts) {
    const counted = new Set<string>();
    for (const term of [assertion.subject, assertion.object]) {
      const kind = term.kind === 'entity' ? NAMED.find((kind) => kind === term.type) : undefined;
      if (term.kind !== 'entity' || !kind) {
        continue;
      }
      const label = term.label ?? term.entity;
      const linked = /^(?:echo|did):/.test(term.entity);
      // An unlinked name has a key of its own in every message, so its label is what its mentions share.
      const id = linked ? term.entity : `${kind}:${label.toLowerCase()}`;
      // A name that is both subject and object is still in one fact.
      if (!counted.has(id)) {
        counted.add(id);
        found.set(id, { id, label, kind, linked, facts: (found.get(id)?.facts ?? 0) + 1 });
      }
    }
  }
  return [...found.values()].sort(
    (left, right) => NAMED.indexOf(left.kind) - NAMED.indexOf(right.kind) || right.facts - left.facts,
  );
};

/** The run's diagram as the scene document `Scene2DView` draws. */
export const pipelineDocument = (state: Pipeline.State): Scene.SceneDocument =>
  DSL.readScenes(pipelineScene(state)).document;
