//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import { type Database, Filter, Query } from '@dxos/echo';

import { Graph } from '#types';

import { ExplorerArticle, type ExplorerArticleProps } from '../ExplorerArticle/ExplorerArticle.tsx';

export type SpaceExplorerArticleProps = Pick<ExplorerArticleProps, 'badges' | 'adornments'> & {
  role: string;
  attendableId: string;
  db?: Database.Database;
};

/**
 * The explorer of a whole space: an {@link ExplorerArticle} over a Graph that is made here and stored nowhere, so a
 * space can be explored before anyone creates a Graph in it.
 */
export const SpaceExplorerArticle = ({ role, attendableId, db, badges, adornments }: SpaceExplorerArticleProps) => {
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
      viewStateId={attendableId}
      badges={badges}
      adornments={adornments}
    />
  );
};

SpaceExplorerArticle.displayName = 'SpaceExplorerArticle';
