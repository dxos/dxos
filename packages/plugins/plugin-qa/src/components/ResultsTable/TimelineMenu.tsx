//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import * as Menu from '@dxos/react-ui/Menu';
import { useTranslation } from '@dxos/react-ui/Theme';

import { type DashboardProps } from '#model';

import { QaNamespace } from '../../namespace.ts';

export type TimelineMenuProps = Pick<DashboardProps, 'view' | 'onViewChange'> & { children: ReactNode };

/** Which runs the columns are, chosen from a menu at the pointer. */
export const TimelineMenu = ({ view, onViewChange, children }: TimelineMenuProps) => {
  const { t } = useTranslation(QaNamespace.key);
  return (
    <Menu.Root>
      <Menu.ContextTrigger asChild>
        {/* A track of no minimum, or the table grows to all of its rows and does not scroll. */}
        <div className='grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,1fr)]'>{children}</div>
      </Menu.ContextTrigger>
      <Menu.Content>
        <Menu.CheckboxItem
          item={{
            value: 'group-by-day',
            label: t('table.group-by-day.label'),
            icon: 'ph--calendar-blank--regular',
            // By metrics, no column is a run.
            disabled: view.axis !== 'runs',
          }}
          checked={view.groupByDay}
          onCheckedChange={(groupByDay) => onViewChange({ ...view, groupByDay })}
        />
        <Menu.CheckboxItem
          item={{ value: 'only-main', label: t('table.show-only-main.label'), icon: 'ph--git-branch--regular' }}
          checked={view.onlyMain}
          onCheckedChange={(onlyMain) => onViewChange({ ...view, onlyMain })}
        />
      </Menu.Content>
    </Menu.Root>
  );
};

TimelineMenu.displayName = 'TimelineMenu';
