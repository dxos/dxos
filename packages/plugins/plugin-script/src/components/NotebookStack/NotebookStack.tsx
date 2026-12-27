//
// Copyright 2025 DXOS.org
//

import React, { useCallback, useState } from 'react';

import { Obj } from '@dxos/echo';
import { moveItems, useContainerId, useMove } from '@dxos/react-ui-dnd';
import { Mosaic, type MosaicTileProps } from '@dxos/react-ui-mosaic';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Menu from '@dxos/react-ui/Menu';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Util from '@dxos/react-ui/Util';
import { mx } from '@dxos/ui-theme';

import { Notebook } from '#types';

import { ScriptNamespace } from '../../namespace.ts';
import { type TypescriptEditorProps } from '../TypescriptEditor/index.ts';
import { NotebookCell, type NotebookCellProps } from './NotebookCell.tsx';
import { NotebookMenu } from './NotebookMenu.tsx';

const minSectionHeight = 'min-h-[16rem]';

const getCellId = (cell: Notebook.Cell) => cell.id;

export type NotebookStackProps = Util.ThemedClassName<
  {
    notebook?: Notebook.Notebook;
  } & (Pick<NotebookSectionProps, 'db' | 'graph' | 'promptResults' | 'onCellInsert' | 'onCellDelete'> &
    Pick<TypescriptEditorProps, 'env'>)
>;

export const NotebookStack = Util.composable<HTMLDivElement, NotebookStackProps>(
  ({ notebook, db, graph, promptResults, onCellInsert, onCellDelete, env, ...props }, forwardedRef) => {
    const [viewport, setViewport] = useState<HTMLElement | null>(null);

    // Stable Tile identity: an inline component is a new type each render, so Mosaic would unmount and
    // remount every cell (losing editor state) whenever this component re-renders.
    const Tile = useCallback(
      (tileProps: MosaicTileProps<Notebook.Cell>) => (
        <NotebookSection
          {...tileProps}
          db={db}
          graph={graph}
          promptResults={promptResults}
          onCellInsert={onCellInsert}
          onCellDelete={onCellDelete}
          env={env}
        />
      ),
      [db, graph, promptResults, onCellInsert, onCellDelete, env],
    );

    const listId = `notebook:${notebook?.id ?? 'anon'}`;
    const eventHandler = useMove<Notebook.Cell>({
      id: useContainerId(listId),
      listId,
      ids: notebook?.cells.map(getCellId) ?? [],
      onMove: (move) => {
        let moved = false;
        if (notebook) {
          Obj.update(notebook, (notebook) => {
            moved = moveItems(notebook.cells, { getId: getCellId, move });
          });
        }
        return moved;
      },
    });

    return (
      <Mosaic.Container
        asChild
        orientation='vertical'
        autoScroll={viewport}
        eventHandler={eventHandler}
        ref={forwardedRef}
      >
        <ScrollArea.Root orientation='vertical' {...Util.composableProps(props)}>
          <ScrollArea.Viewport ref={setViewport}>
            <Mosaic.Stack orientation='vertical' items={notebook?.cells ?? []} getId={getCellId} Tile={Tile} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Mosaic.Container>
    );
  },
);

type NotebookSectionProps = MosaicTileProps<Notebook.Cell> &
  Pick<NotebookCellProps, 'db' | 'graph' | 'promptResults' | 'onCellInsert' | 'onCellDelete' | 'env'>;

// TODO(burdon): Option for narrow rail (with compact buttons that align with first button in toolbar).
// TODO(burdon): Reinstate a Mosaic-native resize affordance for query cells (currently a fixed min-height).
const NotebookSection = ({
  data: cell,
  db,
  env,
  graph,
  promptResults,
  onCellInsert,
  onCellDelete,
  ...tileProps
}: NotebookSectionProps) => {
  const { t } = Hooks.useTranslation(ScriptNamespace.key);
  const resizable = cell.type === 'query';
  const [dragHandle, setDragHandle] = useState<HTMLButtonElement | null>(null);

  return (
    <Mosaic.Tile
      {...tileProps}
      data={cell}
      dragHandle={dragHandle}
      classNames={mx(
        'grid grid-cols-[min-content_1fr] overflow-visible border border-separator-subtle',
        resizable && minSectionHeight,
      )}
    >
      {/* Side rail */}
      <Layout.Flex column classNames='p-1 border-e border-separator-subtle dx-attention-surface'>
        <Button.Root
          ref={setDragHandle}
          variant='ghost'
          icon='ph--dots-six-vertical--regular'
          iconOnly
          label='Drag handle'
        />
        <Menu.Root>
          <Menu.Trigger asChild>
            <Button.Root
              variant='ghost'
              icon='ph--dots-three--regular'
              iconOnly
              label={t('notebook-cell-insert.label')}
            />
          </Menu.Trigger>
          <NotebookMenu cell={cell} onCellInsert={onCellInsert} onCellDelete={onCellDelete} />
        </Menu.Root>
      </Layout.Flex>

      <NotebookCell db={db} cell={cell} env={env} graph={graph} promptResults={promptResults} />
    </Mosaic.Tile>
  );
};
