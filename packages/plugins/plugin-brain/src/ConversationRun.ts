//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Effect from 'effect/Effect';

import { AiUsage } from '@dxos/ai';
import * as Pipeline from '@dxos/echo-memory/Pipeline';
import * as RdfStore from '@dxos/echo-memory/RdfStore';

/** What one reading of a conversation or an article did. */
export type Run = {
  /** The URI of what was read. */
  readonly id: string;
  readonly name: string;
  /** What it is read by. */
  readonly unit: 'messages' | 'paragraphs' | 'items';
  readonly status: 'done' | 'failed';
  /** Epoch milliseconds. */
  readonly start: number;
  readonly end: number;
  readonly read: number;
  readonly facts: number;
  /** ISO times the first and last message read were sent. */
  readonly firstItemAt?: string;
  readonly lastItemAt?: string;
  readonly calls: readonly AiUsage.Call[];
};

const EXTRACT = 'extract-facts';

/** The steps of `read` in `@dxos/pipeline-conversation`, in the order it runs them. */
const stagesOf = ({ unit }: Run): readonly (readonly [id: string, label: string])[] => [
  ['read', `Read ${unit}`],
  ['match-contacts', 'Match contacts'],
  [EXTRACT, 'Extract facts'],
];

const usageOf = ({ model, modelId, ...call }: AiUsage.Call): Pipeline.ModelUsage => {
  const tokens = {
    inputTokens: call.inputTokens,
    outputTokens: call.outputTokens,
    cacheReadTokens: call.cacheReadTokens ?? 0,
    cacheWriteTokens: call.cacheWriteTokens ?? 0,
  };
  const pricing = modelId === undefined ? undefined : AiUsage.pricingOf(modelId);
  return { model, calls: 1, ...tokens, ...(pricing ? { costUsd: AiUsage.cost(tokens, pricing) } : {}) };
};

const addUsage = (usages: readonly Pipeline.ModelUsage[], next: Pipeline.ModelUsage): Pipeline.ModelUsage[] => {
  const known = usages.find(({ model }) => model === next.model);
  if (!known) {
    return [...usages, next];
  }
  const sum: Pipeline.ModelUsage = {
    model: known.model,
    calls: known.calls + next.calls,
    inputTokens: known.inputTokens + next.inputTokens,
    outputTokens: known.outputTokens + next.outputTokens,
    cacheReadTokens: known.cacheReadTokens + next.cacheReadTokens,
    cacheWriteTokens: known.cacheWriteTokens + next.cacheWriteTokens,
    ...(known.costUsd !== undefined && next.costUsd !== undefined ? { costUsd: known.costUsd + next.costUsd } : {}),
  };
  return usages.map((usage) => (usage === known ? sum : usage));
};

const pick = (times: readonly (string | undefined)[], index: 0 | -1): string | undefined =>
  times
    .filter((time) => time !== undefined)
    .sort()
    .at(index);

/** The conversation's state after `run`: the totals of every run so far, and the status of this one. */
export const merge = (previous: Pipeline.State | undefined, run: Run): Pipeline.State => {
  const source = previous?.sources[0];
  const items = (source?.items ?? 0) + run.read;
  const firstItemAt = pick([source?.firstItemAt, run.firstItemAt], 0);
  const lastItemAt = pick([source?.lastItemAt, run.lastItemAt], -1);
  return {
    id: run.id,
    name: run.name,
    status: run.status,
    startedAt: previous?.startedAt ?? new Date(run.start).toISOString(),
    endedAt: new Date(run.end).toISOString(),
    activeMs: (previous?.activeMs ?? 0) + run.end - run.start,
    sources: [
      {
        id: run.id,
        label: run.name,
        items,
        ...(firstItemAt ? { firstItemAt } : {}),
        ...(lastItemAt ? { lastItemAt } : {}),
      },
    ],
    stages: stagesOf(run).map(([id, label], order) => ({
      id,
      label,
      order,
      items,
      models:
        id === EXTRACT
          ? run.calls
              .map(usageOf)
              .reduce(addUsage, [...(previous?.stages.find((stage) => stage.id === EXTRACT)?.models ?? [])])
          : [],
    })),
    facts: (previous?.facts ?? 0) + run.facts,
  };
};

/** Adds `run` to what the space's store records of the conversation. */
export const record = Effect.fnUntraced(function* (store: RdfStore.Service, run: Run) {
  const node = Pipeline.iriOf(run);
  const rows = yield* store.query(
    `SELECT ?state WHERE { GRAPH <${Pipeline.GRAPH}> { <${node}> <${Pipeline.STATE}> ?state } }`,
  );
  // A state that this version cannot read, such as one a newer version wrote, is not continued, so it is not deleted.
  const stored = rows.flatMap(({ state: term }) =>
    term ? Pipeline.fromValues([term.value]).map((state) => ({ term, state })) : [],
  );
  // Two devices that read at once each leave a state; the one that saw more is continued.
  const previous = stored
    .map(({ state }) => state)
    .sort((left, right) => (right.sources[0]?.items ?? 0) - (left.sources[0]?.items ?? 0))
    .at(0);
  const quad = (state: RdfStore.Quad['o']): RdfStore.Quad => ({
    s: { termType: 'NamedNode', value: node },
    p: { termType: 'NamedNode', value: Pipeline.STATE },
    o: state,
    g: { termType: 'NamedNode', value: Pipeline.GRAPH },
  });
  yield* store.write([
    { _tag: 'delete', quads: stored.map(({ term }) => quad(term)) },
    {
      _tag: 'insert',
      quads: Pipeline.toQuads(merge(previous, run)).map(({ object }) =>
        quad({ termType: 'Literal', value: object.value, datatype: Pipeline.JSON_DATATYPE }),
      ),
    },
  ]);
});
