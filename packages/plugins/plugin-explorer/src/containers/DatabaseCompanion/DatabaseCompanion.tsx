//
// Copyright 2026 DXOS.org
//

import React, { useCallback } from 'react';

import { type Database, Obj } from '@dxos/echo';
import { type BrowserState } from '@dxos/react-ui-explorer';
import * as Panel from '@dxos/react-ui/Panel';

import { useExplorerViewState } from '#hooks';

import { SpaceBrowser } from '../ExplorerArticle/SpaceBrowser.tsx';

export type DatabaseCompanionProps = {
  role?: string;
  /** The plank the companion is beside, whose place in the explorer it shares. */
  attendableId?: string;
  /** The object the plank shows, whose type the companion opens on; none beside a space's explorer. */
  subject?: Obj.Unknown;
  /** The database to read, where there is no object to take it from. */
  db?: Database.Database;
};

/**
 * The browser of the space's objects in a pane beside a plank: the columns the article has, one at a time. Beside the
 * explorer it lists the objects of the type the explorer is on; beside an object, those of the object's type.
 */
export const DatabaseCompanion = ({ role = 'article', attendableId, subject, db: dbProp }: DatabaseCompanionProps) => {
  const db = dbProp ?? (subject && Obj.getDatabase(subject));
  const [view, updateView] = useExplorerViewState(attendableId);
  // The browser's own first column is not asked for: a type it chose itself would start it again.
  const typename = view.browsed ?? (subject && Obj.getTypename(subject));
  const handleBrowserChange = useCallback(
    (browser: BrowserState | undefined) => updateView((state) => ({ ...state, browser })),
    [updateView],
  );

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Body>
        <SpaceBrowser
          db={db}
          layout='column'
          typename={typename}
          classNames='dx-base-surface h-full'
          state={view.browser}
          onStateChange={handleBrowserChange}
        />
      </Panel.Body>
    </Panel.Root>
  );
};

DatabaseCompanion.displayName = 'DatabaseCompanion';
