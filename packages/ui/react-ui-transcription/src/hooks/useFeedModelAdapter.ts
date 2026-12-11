//
// Copyright 2025 DXOS.org
//

import { useEffect, useMemo } from 'react';

import type { Obj } from '@dxos/echo';

import { type ChunkRenderer, TranscriptModel } from '../model/index.ts';

/**
 * Feeds an array of objects (typically from `useQuery(db, Query.from(feed))`) into a
 * `TranscriptModel`, appending each new tail item as the array grows, and re-rendering an item already shown when
 * what it renders to changes (e.g. annotations folded into it after it was appended).
 *
 * @param renderer - chunk renderer.
 * @param objects - current snapshot of feed items.
 * @param initialChunks - chunks to seed the model with on first render.
 */
export const useFeedModelAdapter = <T extends Obj.Unknown>(
  renderer: ChunkRenderer<T>,
  objects: readonly T[],
  initialChunks: T[] = [],
): TranscriptModel<T> => {
  const model = useMemo(() => new TranscriptModel<T>(renderer, initialChunks), [renderer]);

  // What each chunk last rendered to; compared by output, since a live query may hand back a new object for an item that did not change.
  const rendered = useMemo(() => new Map<string, string>(), [model]);

  // A query result changes identity and length together as it grows, so append by id rather than by position.
  useEffect(() => {
    const known = new Map(model.chunks.map((chunk, index) => [chunk.id, index]));
    for (const chunk of objects) {
      const index = known.get(chunk.id);
      const lines = renderer(chunk, index ?? model.chunks.length).join('\n');
      if (index === undefined) {
        model.appendChunk(chunk);
      } else if ((rendered.get(chunk.id) ?? renderer(model.chunks[index], index).join('\n')) !== lines) {
        model.updateChunk(chunk);
      }
      rendered.set(chunk.id, lines);
    }
  }, [model, renderer, rendered, objects]);

  return model;
};
