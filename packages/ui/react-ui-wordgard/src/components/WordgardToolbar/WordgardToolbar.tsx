//
// Copyright 2026 DXOS.org
//

import React, { memo, useMemo } from 'react';

import { ActionToolbar, useMenuActions } from '@dxos/react-ui-menu';
import type * as Util from '@dxos/react-ui/Util';

import { type WordgardToolbarActionsProps, createWordgardToolbarActions } from './actions.ts';

export type WordgardToolbarProps = Util.ThemedClassName<
  {
    attendableId?: string;
    /** Draw the toolbar as active whatever has attention. */
    alwaysActive?: boolean;
  } & WordgardToolbarActionsProps
>;

/** Formatting toolbar for a Wordgard editor, rendered with the Composer menu system. */
export const WordgardToolbar = memo(
  ({
    classNames,
    attendableId,
    alwaysActive,
    state,
    getEditor,
    showBlocks,
    showFormatting,
    showLists,
    showTables,
    showImage,
    showHistory,
  }: WordgardToolbarProps) => {
    const actions = useMemo(
      () =>
        createWordgardToolbarActions({
          state,
          getEditor,
          showBlocks,
          showFormatting,
          showLists,
          showTables,
          showImage,
          showHistory,
        }),
      [state, getEditor, showBlocks, showFormatting, showLists, showTables, showImage, showHistory],
    );
    const menuActions = useMenuActions(actions);

    return (
      <ActionToolbar {...menuActions} attendableId={attendableId} alwaysActive={alwaysActive} classNames={classNames} />
    );
  },
);

WordgardToolbar.displayName = 'WordgardToolbar';
