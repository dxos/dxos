//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import { Filter, Ref } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { log } from '@dxos/log';
import * as ScriptSkill from '@dxos/plugin-script/ScriptSkill';
import { type ActionGraphProps, ActionToolbar, MenuBuilder, useMenuBuilder } from '@dxos/react-ui-menu';

import { ListModule, type ListRow } from './ListModule.tsx';
import { useSupport } from './SupportContext.tsx';

/**
 * The space's routines, with the action that makes the Script run on every new message in the mailbox: the same
 * `AutomateScript` operation the assistant calls when asked to.
 */
export const RoutinesModule = () => {
  const support = useSupport();
  const db = support?.space.db;
  const routines = useQuery(db, Filter.type(Routine.Routine));
  const [script] = useQuery(db, Filter.type(Script.Script));
  const { invokePromise } = Hooks.useOperationInvoker();
  const [pending, setPending] = useState(false);

  const automated = routines.length > 0;
  const menu = useMenuBuilder(
    (): ActionGraphProps =>
      MenuBuilder.make()
        .text('title', { label: automated ? `Routines (${routines.length})` : 'Routines' })
        .separator('gap')
        .action(
          'automate',
          {
            label: 'Run the script on new mail',
            icon: 'ph--lightning--regular',
            disabled: !support || !script || automated || pending,
            disposition: 'toolbar',
            testId: 'support.automate',
          },
          () => {
            if (!support || !script) {
              return;
            }
            setPending(true);
            void invokePromise(
              ScriptSkill.AutomateScript,
              { script: Ref.make(script), source: Ref.make(support.mailbox), name: 'Tally senders on new mail' },
              { spaceId: support.space.id },
            )
              .then(({ error }) => error && log.catch(error))
              .finally(() => setPending(false));
          },
        )
        .build(),
    [support, script, automated, pending, routines.length, invokePromise],
  );

  const rows = useMemo<ListRow[]>(
    () =>
      routines.map((routine) => {
        const target = Routine.runnableRef(routine)?.target;
        const triggers = routine.triggers.length;
        return {
          id: routine.id,
          label: routine.name ?? 'Routine',
          description: `${target?.name ?? 'Operation'} · ${triggers} trigger${triggers === 1 ? '' : 's'}`,
          icon: 'ph--lightning--regular',
        };
      }),
    [routines],
  );

  return (
    <ListModule
      title='Routines'
      rows={rows}
      empty='No routines yet. Run the script once, then have it run on new mail.'
      testId='support.routines'
      header={<ActionToolbar {...menu} alwaysActive />}
    />
  );
};
