//
// Copyright 2026 DXOS.org
//

import React, { useSyncExternalStore } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Theme from '@dxos/react-ui/Theme';

import { ISSUE_COMMAND, runCommand } from '../commands.ts';

/**
 * The top bar's "Submit issue" button: the same command the menu (⇧⌘P) runs, one click away. It runs
 * the registered command rather than owning a dialog, so the issue records the page as the menu would.
 */
export const IssueButtonIsland = () => {
  const themeMode = useSyncExternalStore(subscribeToDocumentClass, () =>
    document.documentElement.classList.contains('dark') ? ('dark' as const) : ('light' as const),
  );
  return (
    <Theme.Provider tx={Theme.defaultTx} themeMode={themeMode}>
      <Button.Root
        variant='ghost'
        compact
        icon='ph--bug--regular'
        label='Submit issue'
        iconOnly
        showTooltip={false}
        onClick={() => runCommand(ISSUE_COMMAND)}
        data-testid='issue-button'
      />
    </Theme.Provider>
  );
};

const subscribeToDocumentClass = (onChange: () => void) => {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributeFilter: ['class'] });
  return () => observer.disconnect();
};
