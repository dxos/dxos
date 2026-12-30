//
// Copyright 2023 DXOS.org
//

import React, { useCallback, useMemo } from 'react';

import * as AppHooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as ToolkitHooks from '@dxos/app-toolkit/Hooks';
import * as MissingPlugin from '@dxos/app-toolkit/MissingPlugin';
import * as ToolkitObjectCard from '@dxos/app-toolkit/ObjectCard';
import { Obj, Type } from '@dxos/echo';
import * as GraphHooks from '@dxos/plugin-graph/Hooks';
import { Masonry } from '@dxos/react-ui-masonry';
import {
  type ActionExecutor,
  type ActionGraphProps,
  ActionToolbar,
  MenuBuilder,
  graphActions,
  isToolbarAction,
  useMenuBuilder,
} from '@dxos/react-ui-menu';
import * as Card from '@dxos/react-ui/Card';
import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { ObjectCard, RelatedTypeFilter } from '#components';
import { useRelatedObjects, useRelatedTypeFilter } from '#hooks';
import { SpaceSurface } from '#types';

import { SpaceNamespace } from '../../namespace.ts';

export const RecordArticle = ({ role, subject, attendableId }: AppSurface.ObjectArticleProps) => {
  const { t } = Hooks.useTranslation(SpaceNamespace.key);
  const { actions, onAction } = useMenuActions(attendableId);
  // Obj.getType fails for database-registered (dynamic) schemas due to DXN mismatch;
  // fall back to typename query which matches TypeSchema.typename.
  const db = Obj.getDatabase(subject);
  const typename = Obj.getTypename(subject);
  const schema =
    Obj.getType(subject) ??
    (typename && db
      ? db.graph.registry
          .list()
          .filter(Type.isType)
          .find((t) => Type.getTypename(t) === typename)
      : undefined);
  const icon = schema && Type.getDatabase(schema) != null ? 'ph--cube--regular' : undefined;
  const pluginMissing = usePluginMissing(schema);

  // Keyed by the record, not this article, so every view of the record shares the same filter.
  const relatedObjects = useRelatedObjects(db, subject, { references: true, relations: true });
  const { types, items: related, toggle } = useRelatedTypeFilter(relatedObjects, Obj.getURI(subject).toString());
  const singleColumn = related.length === 1;

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <ActionToolbar {...actions} attendableId={attendableId} onAction={onAction} />
      </Panel.Header>
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport classNames='p-4 space-y-4'>
            {pluginMissing && (
              <MissingPlugin.Root plugin={typename && MissingPlugin.getPluginKey(typename)}>
                {t('plugin-disabled.message')}
              </MissingPlugin.Root>
            )}
            <ToolkitObjectCard.Root>
              <ToolkitObjectCard.Header subject={subject} icon={icon} />
              <Card.Body>
                <Surface.Surface type={AppSurface.CardContent} data={{ subject }} limit={1} />
              </Card.Body>
            </ToolkitObjectCard.Root>

            {/* TODO(burdon): Only show label if surface exists? */}
            {/* TODO(burdon): Remove this section — move the related actions into the object menu. */}
            <Layout.Flex column gap='form'>
              <Field.Root>
                <Field.Label>{t('related-actions.label')}</Field.Label>
              </Field.Root>
              <Surface.Surface type={SpaceSurface.Prompts} data={{ subject, attendableId: subject.id }} limit={1} />
            </Layout.Flex>

            {/* Gated on the unfiltered set so hiding every type does not remove the filter itself. */}
            {relatedObjects.length > 0 && (
              <Layout.Flex column gap='form' classNames={['dx-expand', singleColumn ? 'dx-card-max-width' : 'w-full']}>
                <Field.Root>
                  <Field.Label>{t('related-objects.label')}</Field.Label>
                </Field.Root>
                {/* `self-start` so the group sizes to its icons rather than stretching this column. */}
                <RelatedTypeFilter classNames='self-start' types={types} onToggle={toggle} />
                {/* The masonry's own gutter would inset these cards relative to the record card above,
                    which shares this column — the scroll padding is the article's to own, not theirs. */}
                {/* `centered={false}`: centred columns drift right of the record card above them, which shares
                    this column. `scroll={false}`: the article's viewport scrolls the cards with the record. */}
                <Masonry.Root Tile={ObjectCard} columns={singleColumn ? 1 : undefined} centered={false}>
                  <Masonry.Viewport items={related} scroll={false} />
                </Masonry.Root>
              </Layout.Flex>
            )}
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    </Panel.Root>
  );
};

//
// Hooks
//

/**
 * True when the type is static but no enabled plugin contributes it (the registry keeps a disabled plugin's types), in
 * an app whose plugins the user can change.
 */
const usePluginMissing = (schema: Type.AnyEntity | undefined): boolean => {
  const registryAvailable = ToolkitHooks.usePluginRegistryAvailable();
  const contributed = AppHooks.useCapabilities(AppCapabilities.Schema);
  const missing = useMemo(() => {
    if (!schema || Type.getDatabase(schema) != null) {
      return false;
    }
    const uri = Type.getURI(schema);
    return !contributed.flat().some((type) => Type.getURI(type) === uri);
  }, [schema, contributed]);
  return missing && registryAvailable;
};

/**
 * Toolbar actions for the record, sourced from its own app-graph node (`disposition: 'toolbar'`).
 *
 * The record view is type-agnostic, so it must not know which actions a given type affords. Any plugin
 * contributes them to the object's node instead — plugin-crm donates enrichment for `Person` /
 * `Organization` — which keeps plugin-space free of a dependency on them and makes each action appear
 * only for the types that declare it.
 */
const useMenuActions = (
  attendableId?: string,
): { actions: ReturnType<typeof useMenuBuilder>; onAction: ActionExecutor } => {
  const { graph } = ToolkitHooks.useAppGraph();
  const runAction = GraphHooks.useActionRunner();

  const menuActions = useMenuBuilder(
    (get): ActionGraphProps =>
      attendableId
        ? MenuBuilder.make()
            .subgraph(graphActions(graph, get, attendableId, { filter: isToolbarAction }))
            .build()
        : MenuBuilder.make().build(),
    [graph, attendableId],
  );

  const onAction: ActionExecutor = useCallback(
    (action) => {
      void runAction(action, { caller: SpaceNamespace.key });
    },
    [runAction],
  );

  return { actions: menuActions, onAction };
};

RecordArticle.displayName = 'RecordArticle';
