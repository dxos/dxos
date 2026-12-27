//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { type SpaceId } from '@dxos/keys';

import { MarkdownOperation, type Settings } from '#types';

import { type GrammarChecker } from '../proofing/index.ts';

/**
 * The grammar engine the `grammar` setting names; one that is off still names `model`, since a document can turn the
 * check on by itself. `model` sends the changed blocks to a cheap model through `MarkdownOperation.CheckGrammar`, in
 * the document's space, since the AI service is per space; a local engine (Harper) would be another case here.
 */
export const useGrammarChecker = (engine: Settings.GrammarEngine | undefined, spaceId?: SpaceId): GrammarChecker => {
  const { invokePromise } = Hooks.useOperationInvoker();
  return useMemo(() => {
    switch (engine) {
      case 'model':
      case 'off':
      case undefined:
        return {
          check: (blocks) =>
            Effect.gen(function* () {
              // Indices, not block keys, identify blocks to the model: a key is the block's whole text.
              const { data, error } = yield* Effect.promise(() =>
                invokePromise(
                  MarkdownOperation.CheckGrammar,
                  { blocks: blocks.map(({ text }, index) => ({ id: String(index), text })) },
                  { spaceId },
                ),
              );
              if (error) {
                return yield* Effect.die(error);
              }

              return (data?.issues ?? []).flatMap(({ id, ...issue }) => {
                const block = blocks[Number(id)];
                return block ? [{ ...issue, key: block.key }] : [];
              });
            }),
        };
    }
  }, [engine, invokePromise, spaceId]);
};
