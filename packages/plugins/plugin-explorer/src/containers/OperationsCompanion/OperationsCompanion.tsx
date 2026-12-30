//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Obj } from '@dxos/echo';
import { OperationList, shortTypename } from '@dxos/react-ui-explorer';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';

import { getBrowsedTypename, useExplorerViewState, useTypeOperations } from '#hooks';

import { ExplorerNamespace } from '../../namespace.ts';

export type OperationsCompanionProps = {
  role?: string;
  /** The plank the companion is beside, whose place in the explorer it shares. */
  attendableId?: string;
  /** The object the plank shows, whose type the companion is on; none beside a space's explorer. */
  subject?: Obj.Unknown;
};

/**
 * The operations of one type in a pane beside a plank: beside the explorer, of the type that is chosen there; beside
 * an object, of the object's type.
 */
export const OperationsCompanion = ({ role = 'article', attendableId, subject }: OperationsCompanionProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const [view] = useExplorerViewState(attendableId);
  const typename = getBrowsedTypename(view) ?? (subject && Obj.getTypename(subject));
  const operations = useTypeOperations(typename);

  return (
    <Panel.Root role={role}>
      <Panel.Body>
        {typename ? (
          <OperationList title={shortTypename(typename)} operations={operations} />
        ) : (
          <Status.Empty classNames='h-full' data-testid='explorer.operations-companion.empty'>
            {t('operations-companion.empty.message')}
          </Status.Empty>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

OperationsCompanion.displayName = 'OperationsCompanion';
