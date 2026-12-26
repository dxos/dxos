//
// Copyright 2023 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import type * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Collection, Obj } from '@dxos/echo';
import * as SpaceOperation from '@dxos/plugin-space/SpaceOperation';
import { nudgeMove, useContainerId, useMove } from '@dxos/react-ui-dnd';
import { ActionMenu, createMenuAction } from '@dxos/react-ui-menu';
import { Mosaic } from '@dxos/react-ui-mosaic';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { isNonNullable } from '@dxos/util';

import { Stack, type StackSectionItem } from '#components';
import { StackCapabilities } from '#types';

import { StackNamespace } from '../../namespace.ts';
import { getSectionId, moveSection } from './sections.ts';

export type StackArticleProps = AppSurface.ObjectArticleProps<Collection.Collection>;

export const StackArticle = ({ attendableId, subject: collection }: StackArticleProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const heights = Hooks.useCapability(StackCapabilities.SectionHeights);
  const { t } = UiHooks.useTranslation(StackNamespace.key);
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});

  const collectionObjects = useAtomValue(createCollectionObjects(collection));
  const items = useMemo<StackSectionItem[]>(
    () => collectionObjects.map((object) => ({ id: Obj.getURI(object), object })),
    [collectionObjects],
  );
  const ids = useMemo(() => items.map(getId), [items]);

  const collapsed = useMemo<ReadonlySet<string>>(
    () => new Set(Object.keys(collapsedSections).filter((id) => collapsedSections[id])),
    [collapsedSections],
  );

  const listId = Obj.getURI(collection);
  const eventHandler = useMove<StackSectionItem>({
    id: useContainerId(listId),
    listId,
    ids,
    onMove: (move) => moveSection(collection, move),
  });

  const handleNudge = useCallback(
    (id: string, direction: 'up' | 'down') => {
      const move = nudgeMove({ ids, id, direction });
      if (move) {
        moveSection(collection, move);
      }
    },
    [collection, ids],
  );
  const handleMoveUp = useCallback((id: string) => handleNudge(id, 'up'), [handleNudge]);
  const handleMoveDown = useCallback((id: string) => handleNudge(id, 'down'), [handleNudge]);

  const handleDelete = useCallback(
    (id: string) => {
      const index = collection.objects.findIndex((ref) => getSectionId(ref) === id);
      if (index >= 0) {
        Obj.update(collection, (collection) => {
          collection.objects.splice(index, 1);
        });
      }
    },
    [collection],
  );

  const handleAdd = useCallback(
    async (id: string) => {
      const { data } = await invokePromise(SpaceOperation.OpenObjectForm, {
        target: collection,
        navigable: false,
      });
      const object = data?.target;
      if (!object) {
        return;
      }

      // The created object is appended; move it to immediately after the originating section.
      const createdId = Obj.getURI(object);
      const others = collection.objects.map(getSectionId).filter((other) => other != null && other !== createdId);
      const anchor = others.indexOf(id);
      if (anchor !== -1) {
        moveSection(collection, { id: createdId, before: others[anchor + 1] });
      }
    },
    [collection, invokePromise],
  );

  const handleCollapse = useCallback(
    (id: string, value: boolean) => setCollapsedSections((prev) => ({ ...prev, [id]: value })),
    [],
  );

  const handleCollapseAll = useCallback(
    () => setCollapsedSections(Object.fromEntries(collectionObjects.map((object) => [Obj.getURI(object), true]))),
    [collectionObjects],
  );

  const handleExpandAll = useCallback(() => setCollapsedSections({}), []);

  const optionsMenu = useMemo(
    () => [
      createMenuAction('collapse-all', handleCollapseAll, {
        label: ['collapse-all.label', { ns: StackNamespace.key }],
        icon: 'ph--arrows-in-line-vertical--regular',
        testId: 'stack.collapse-all',
      }),
      createMenuAction('expand-all', handleExpandAll, {
        label: ['expand-all.label', { ns: StackNamespace.key }],
        icon: 'ph--arrows-out-line-vertical--regular',
        testId: 'stack.expand-all',
      }),
    ],
    [handleCollapseAll, handleExpandAll],
  );

  const handleAddSection = useCallback(
    () =>
      invokePromise(SpaceOperation.OpenObjectForm, {
        target: collection,
        navigable: false,
      }),
    [collection, invokePromise],
  );

  return (
    <Panel.Root>
      <Panel.Header classNames='dx-toolbar-surface'>
        <Toolbar.Root classNames='dx-document'>
          <Button.Root
            icon='ph--plus--regular'
            iconOnly
            label={t('add-section.label')}
            data-testid='stack.addSection'
            onClick={handleAddSection}
          />
          <Toolbar.Separator />
          <ActionMenu actions={optionsMenu}>
            <Button.Root
              icon='ph--dots-three-vertical--regular'
              iconOnly
              label={t('options.label')}
              data-testid='stack.options'
            />
          </ActionMenu>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        <Stack.Root
          id={Obj.getURI(collection)}
          attendableId={attendableId}
          heights={heights}
          collapsed={collapsed}
          eventHandler={eventHandler}
          onCollapse={handleCollapse}
          onAdd={handleAdd}
          onMoveUp={handleMoveUp}
          onMoveDown={handleMoveDown}
          onDelete={handleDelete}
        >
          <Stack.Content data-testid='main.stack'>
            <Stack.Viewport>
              <Mosaic.Stack classNames='dx-document' items={items} getId={getId} Tile={Stack.Section} />
            </Stack.Viewport>
          </Stack.Content>
        </Stack.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

const getId = (item: StackSectionItem) => item.id;

const createCollectionObjects = Atom.family((collection: Collection.Collection) =>
  Atom.make((get) => {
    const snapshot = get(Obj.atom(collection));
    return snapshot.objects.map((ref) => get(Obj.atomReactive(ref))).filter(isNonNullable);
  }),
);

StackArticle.displayName = 'StackArticle';
