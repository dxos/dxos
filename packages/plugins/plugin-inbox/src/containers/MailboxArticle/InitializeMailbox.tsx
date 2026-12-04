//
// Copyright 2024 DXOS.org
//

import React from 'react';

import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Util from '@dxos/react-ui/Util';

import { Initialize } from '#components';
import { createSyncProgressKey } from '#sync';
import { Mailbox } from '#types';

import { InboxNamespace } from '../../namespace.ts';

export type InitializeMailboxProps = {
  mailbox: Mailbox.Mailbox;
};

export const InitializeMailbox = Util.composable<HTMLDivElement, InitializeMailboxProps>(
  ({ mailbox, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(InboxNamespace.key);
    // A first sync leaves the mailbox empty until its first batch lands, which is not an empty mailbox.
    const syncing = ToolkitHooks.useProgressMonitor(createSyncProgressKey(mailbox))?.status === 'running';
    return (
      <Initialize
        {...props}
        target={mailbox}
        noConnectionsMessage={t('no-connections.label')}
        emptyMessage={t(syncing ? 'syncing-mailbox.message' : 'empty-mailbox.message')}
        ref={forwardedRef}
      />
    );
  },
);

InitializeMailbox.displayName = 'InitializeMailbox';
