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
import * as Toolbar from '@dxos/react-ui/Toolbar';
import type * as Util from '@dxos/react-ui/Util';

import { ExplorerNamespace } from '../../namespace.ts';
import { type OperationField, type TypeOperation } from '../SchemaDiagram/index.ts';

const DEFAULT_ICON = 'ph--function--regular';

export type OperationListProps = Util.ThemedClassName<{
  /** Names the type the operations are of, in the header. */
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
          <ScrollArea.Root classNames='max-h-64'>
            <ScrollArea.Viewport>
              <Flex column gap='sm' classNames='p-2 text-sm' data-testid='operation-list.detail'>
                <span className='font-mono text-xs text-description break-all'>{chosen.key}</span>
                {chosen.plugin && <span className='text-xs text-description'>{chosen.plugin}</span>}
                {chosen.description && <span>{chosen.description}</span>}
                <Fields label={t('operations.inputs.label')} fields={chosen.inputs} type={chosen.inputType} />
                <Fields label={t('operations.outputs.label')} fields={chosen.outputs} type={chosen.outputType} />
              </Flex>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Footer>
      )}
    </Panel.Root>
  );
};

OperationList.displayName = 'OperationList';

/** One side of an operation: its fields, name beside type, or its one type; nothing when it takes or gives nothing. */
const Fields = ({ label, fields, type }: { label: string; fields: readonly OperationField[]; type: string }) => {
  if (fields.length === 0 && type === 'void') {
    return null;
  }

  return (
    <Flex column>
      <span className='text-xs text-description'>{label}</span>
      {fields.length === 0 && <span className='font-mono text-xs'>{type}</span>}
      {fields.map(({ name, type, optional }) => (
        <Flex key={name} gap='sm' justify='between'>
          <span className='shrink-0'>{optional ? `${name}?` : name}</span>
          <span className='truncate font-mono text-xs text-description' title={type}>
            {type}
          </span>
        </Flex>
      ))}
    </Flex>
  );
};
