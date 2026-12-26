//
// Copyright 2026 DXOS.org
//

import React, { memo, useMemo } from 'react';

import { ActionToolbar, useMenuActions } from '@dxos/react-ui-menu';
import type * as Util from '@dxos/react-ui/Util';

import { type DocumentToolbarActionsProps, createDocumentToolbarActions } from './actions.ts';

export type DocumentToolbarProps = Util.ThemedClassName<
  {
    attendableId?: string;
    /** Draw the toolbar as active whatever has attention. */
    alwaysActive?: boolean;
  } & DocumentToolbarActionsProps
>;

/** Formatting toolbar for a Wordgard editor, rendered with the Composer menu system. */
export const DocumentToolbar = memo(
  ({
    classNames,
    attendableId,
    alwaysActive,
    state,
    getEditor,
    showComment,
    showBlocks,
    showFormatting,
    showLists,
    showTables,
    showImage,
    showHistory,
    showSearch,
  }: DocumentToolbarProps) => {
    const actions = useMemo(
      () =>
        createDocumentToolbarActions({
          state,
          getEditor,
          showComment,
          showBlocks,
          showFormatting,
          showLists,
          showTables,
          showImage,
          showHistory,
          showSearch,
        }),
      [
        state,
        getEditor,
        showComment,
        showBlocks,
        showFormatting,
        showLists,
        showTables,
        showImage,
        showHistory,
        showSearch,
      ],
    );
    const menuActions = useMenuActions(actions);

    return (
      <ActionToolbar {...menuActions} attendableId={attendableId} alwaysActive={alwaysActive} classNames={classNames} />
    );
  },
);

DocumentToolbar.displayName = 'DocumentToolbar';
