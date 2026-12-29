//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import { Flex } from '@dxos/react-ui/Layout';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as Tag from '@dxos/react-ui/Tag';
import type * as Util from '@dxos/react-ui/Util';

import { ExplorerNamespace } from '../../namespace.ts';
import { type TypeOperation } from '../SchemaDiagram/index.ts';
import { OperationDetail } from './OperationDetail.tsx';

const DEFAULT_ICON = 'ph--function--regular';

export type OperationListProps = Util.ThemedClassName<{
  /** Names the type the operations are of, to a screen reader. */
  title: string;
  operations: readonly TypeOperation[];
}>;

/** The operations that take or give a type, each with a tag for which; the one that is chosen is described below. */
export const OperationList = ({ classNames, title, operations }: OperationListProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const items = useMemo(
    () =>
      operations.map(({ key, name, plugin, icon }) => ({
        value: key,
        label: name,
        description: plugin ?? key,
        icon: icon ?? DEFAULT_ICON,
      })),
    [operations],
  );
  const byKey = useMemo(() => new Map(operations.map((operation) => [operation.key, operation])), [operations]);
  const [value, setValue] = useState<string[]>([]);
  // Another type has other operations, of which none is chosen yet.
  useEffect(() => setValue([]), [operations]);
  const chosen = value.length > 0 ? byKey.get(value[0]) : undefined;

  return (
    <Panel.Root classNames={classNames} data-testid='operation-list'>
      <Panel.Body>
        {items.length === 0 ? (
          <Status.Empty classNames='h-full' data-testid='operation-list.empty'>
            {t('operations.empty.message')}
          </Status.Empty>
        ) : (
          <Listbox.Root
            classNames='h-full'
            items={items}
            selectionMode='single'
            deselectable
            value={value}
            onValueChange={setValue}
            onKeyDown={({ key }) => key === 'Escape' && setValue([])}
          >
            <Listbox.Viewport>
              <Listbox.Content aria-label={t('operations.title', { type: title })}>
                {items.map((item) => (
                  <Listbox.Item key={item.value} item={item} title={item.value} data-testid='operation-list.item'>
                    <Listbox.ItemIcon />
                    <Listbox.ItemText />
                    {/* A block tall, as the row's other cells are, so the tags centre on the title's line. */}
                    <Flex align='center' gap='xs' classNames='h-(--dx-block-size) pe-1.5'>
                      {byKey.get(item.value)?.input && <Tag.Tag hue='neutral'>{t('operations.input.label')}</Tag.Tag>}
                      {byKey.get(item.value)?.output && <Tag.Tag hue='info'>{t('operations.output.label')}</Tag.Tag>}
                    </Flex>
                    <Listbox.ItemDescription />
                  </Listbox.Item>
                ))}
              </Listbox.Content>
            </Listbox.Viewport>
          </Listbox.Root>
        )}
      </Panel.Body>
      {chosen && (
        <Panel.Footer classNames='border-t border-separator'>
          <ScrollArea.Root classNames='max-h-80' data-testid='operation-list.detail'>
            <ScrollArea.Viewport>
              <OperationDetail operation={chosen} />
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Footer>
      )}
    </Panel.Root>
  );
};

OperationList.displayName = 'OperationList';
