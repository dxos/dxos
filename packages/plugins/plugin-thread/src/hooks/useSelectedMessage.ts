//
// Copyright 2026 DXOS.org
//

import { Selection, useViewState, useViewStateActions } from '@dxos/react-ui-attention';

/** The message a companion, such as the facts read from this chat, asks the chat to scroll to; cleared once it has. */
export const useSelectedMessage = (attendableId: string | undefined) => {
  const jumpTo = Selection.resolve(useViewState(Selection.aspect, attendableId), 'single');
  const { clear } = useViewStateActions(Selection.aspect, attendableId);
  return { jumpTo, onJumped: clear };
};
