//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as Tag from '@dxos/react-ui/Tag';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import type * as Util from '@dxos/react-ui/Util';

import { ExplorerNamespace } from '../../namespace.ts';
import { type TypeOperation } from '../SchemaDiagram/index.ts';

const DEFAULT_ICON = 'ph--function--regular';

export type OperationListProps = Util.ThemedClassName<{
  /** Names the type the operations are of, in the header. */
  title: string;
  operations: readonly TypeOperation[];
}>;

/** The operations that take or give a type, each with a tag for which. */
export const OperationList = ({ classNames, title, operations }: OperationListProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const items = useMemo(
    () =>
      operations.map(({ key, name, description, icon }) => ({
        value: key,
        label: name,
        description: description ?? key,
        icon: icon ?? DEFAULT_ICON,
      })),
    [operations],
  );
  const byKey = useMemo(() => new Map(operations.map((operation) => [operation.key, operation])), [operations]);

  return (
    <Panel.Root classNames={classNames} data-testid='operation-list'>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text classNames='truncate'>{t('operations.title', { type: title })}</Toolbar.Text>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {items.length === 0 ? (
          <Status.Empty classNames='h-full' data-testid='operation-list.empty'>
            {t('operations.empty.message')}
          </Status.Empty>
        ) : (
          <ScrollArea.Root>
            <ScrollArea.Viewport>
              <Listbox.Root items={items} selectionMode='none'>
                <Listbox.Content aria-label={t('operations.title', { type: title })}>
                  {items.map((item) => (
                    <Listbox.Item key={item.value} item={item} title={item.value} data-testid='operation-list.item'>
                      <Listbox.ItemIcon />
                      <Listbox.ItemText />
                      {byKey.get(item.value)?.input && <Tag.Tag hue='neutral'>{t('operations.input.label')}</Tag.Tag>}
                      {byKey.get(item.value)?.output && <Tag.Tag hue='info'>{t('operations.output.label')}</Tag.Tag>}
                      <Listbox.ItemDescription />
                    </Listbox.Item>
                  ))}
                </Listbox.Content>
              </Listbox.Root>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

OperationList.displayName = 'OperationList';
