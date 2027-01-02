//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { Filter, Obj, Query } from '@dxos/echo';

import { Graph } from '#types';

import { EXPLORER_COMPANION_DATA } from '../../constants.ts';
import { ExplorerArticle } from '../ExplorerArticle/ExplorerArticle.tsx';

export type ExplorerCompanionProps = {
  role?: string;
  attendableId: string;
  /** The object the plank shows, which the navigator is centred on. */
  subject: Obj.Any;
};

/**
 * The explorer beside an object: an {@link ExplorerArticle} over the object's space, on a Graph that is made here and
 * stored nowhere. It opens on the force graph; its navigator is centred on the object.
 */
export const ExplorerCompanion = ({ role = 'article', attendableId, subject }: ExplorerCompanionProps) => {
  const db = subject ? Obj.getDatabase(subject) : undefined;
  const graph = useMemo(() => Graph.make({ query: { raw: '', ast: Query.select(Filter.everything()).ast } }), [db]);
  if (!db) {
    return null;
  }

  return (
    <ExplorerArticle
      role={role}
      attendableId={attendableId}
      subject={graph}
      db={db}
      // One place for every object of a space, so a viewer's view stays as they move between its objects; the browser's
      // columns name objects, which mean nothing in another space.
      viewStateId={`${EXPLORER_COMPANION_DATA}:${db.spaceId}`}
      variant='force'
      focus={subject.id}
      compact
    />
  );
};

ExplorerCompanion.displayName = 'ExplorerCompanion';
