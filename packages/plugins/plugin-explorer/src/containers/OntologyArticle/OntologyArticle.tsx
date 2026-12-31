//
// Copyright 2026 DXOS.org
//

import * as Cause from 'effect/Cause';
import * as Effect from 'effect/Effect';
import React, { useCallback, useMemo, useState } from 'react';

import * as AppHooks from '@dxos/app-framework/Hooks';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as GraphPath from '@dxos/app-toolkit/GraphPath';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { type Database } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { LayerToggle, OptionPicker, type SchemaBrowserView, type SchemaGraphLayer } from '@dxos/react-ui-explorer';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Panel from '@dxos/react-ui/Panel';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { TYPE_SCOPES, type TypeScope, useExplorerViewState, useOntologyLayer, useOperationSignatures } from '#hooks';

import { DATABASE_SEGMENT } from '../../constants.ts';
import { ExplorerNamespace } from '../../namespace.ts';
import { SpaceSchema } from './SpaceSchema.tsx';

/** The one item of the toggle that makes the boxes list their fields. */
const DETAILED = 'detailed';

const SCOPE_ICONS: Record<TypeScope, string> = {
  populated: 'ph--funnel--regular',
  user: 'ph--user--regular',
  all: 'ph--asterisk--regular',
};

export type OntologyArticleProps = {
  role: string;
  attendableId: string;
  db?: Database.Database;
};

/**
 * The types of a whole space and how they are joined. A type that is chosen is the one the companions beside the
 * article are on, and a type that is opened is listed in the space's database article.
 */
export const OntologyArticle = ({ role, attendableId, db }: OntologyArticleProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const [view, updateView] = useExplorerViewState(attendableId);

  const scope: TypeScope = TYPE_SCOPES.find((scope) => scope === view.scope) ?? 'populated';
  const scopes = useMemo(
    () => TYPE_SCOPES.map((value) => ({ value, icon: SCOPE_ICONS[value], label: t(`type-scope.${value}.label`) })),
    [t],
  );
  const handleScopeChange = useCallback(
    (value: string) => {
      const next = TYPE_SCOPES.find((scope) => scope === value);
      if (next) {
        updateView((state) => ({ ...state, scope: next }));
      }
    },
    [updateView],
  );

  const handleSelect = useCallback(
    // The columns that were kept belong to the type the companion was on.
    (typename: string) => updateView(({ browser, ...state }) => ({ ...state, browsed: typename })),
    [updateView],
  );

  // The database article keeps its place under its own path, which is where the type to list is left for it.
  const databasePath = db && GraphPath.getSpacePath(db.spaceId, DATABASE_SEGMENT);
  const [, updateDatabaseView] = useExplorerViewState(databasePath);
  const { invoke } = AppHooks.useOperationInvoker();
  const handleOpen = useCallback(
    (typename: string) => {
      handleSelect(typename);
      if (!databasePath) {
        return;
      }
      updateDatabaseView(({ browser, ...state }) => ({ ...state, browsed: typename, view: 'browser' }));
      void EffectEx.runPromise(
        invoke(LayoutOperation.Open, { subject: [databasePath] }).pipe(
          // A layout that opens nothing, as a story has, has no handler for it.
          Effect.catchCause((cause) => {
            const error = Cause.squash(cause);
            return error instanceof Operation.NoHandlerError ? Effect.void : Effect.failCause(cause);
          }),
        ),
      );
    },
    [handleSelect, databasePath, updateDatabaseView, invoke],
  );

  const [layerState, setLayerState] = useOntologyLayer(attendableId);
  const layer: SchemaGraphLayer = layerState.layer ?? 'semantic';
  const operations = useOperationSignatures();
  const handleLayerChange = useCallback((layer: SchemaGraphLayer) => setLayerState({ layer }), [setLayerState]);

  // What the diagram shows where the viewer has not chosen, which depends on how many types it draws.
  const [detailed, setDetailed] = useState<boolean>();
  const handleDetailedChange = useCallback(
    (detailed: boolean) => updateView((state) => ({ ...state, detailed })),
    [updateView],
  );
  const handleSchemaChange = useCallback(
    (schema: SchemaBrowserView) => updateView((state) => ({ ...state, schema })),
    [updateView],
  );

  // Home goes back to how the article opens: the diagram fitted, with nothing searched for.
  const [home, setHome] = useState(0);
  const [search, setSearch] = useState('');
  const handleHome = useCallback(() => {
    setHome((count) => count + 1);
    setSearch('');
  }, []);

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      {role === AppSurface.Article.role && (
        <Panel.Header>
          <Toolbar.Root>
            <Button.Root
              variant='ghost'
              iconOnly
              icon='ph--house--regular'
              label={t('home.label')}
              data-testid='explorer.home'
              onClick={handleHome}
            />
            <Input.Root
              noAutoFill
              classNames='grow'
              aria-label={t('schema.search.placeholder')}
              placeholder={t('schema.search.placeholder')}
              value={search}
              onChange={({ target }) => setSearch(target.value)}
              end={
                search ? (
                  <Button.Root
                    variant='ghost'
                    iconOnly
                    icon='ph--x--regular'
                    label={t('search.reset.label')}
                    data-testid='explorer.schema-search.reset'
                    onClick={() => setSearch('')}
                  />
                ) : (
                  <Icon.Icon icon='ph--magnifying-glass--regular' />
                )
              }
              data-testid='explorer.schema-search'
            />
            <LayerToggle value={layer} onValueChange={handleLayerChange} />
            <Toolbar.ToggleGroup
              type='multiple'
              value={detailed ? [DETAILED] : []}
              onValueChange={(value) => handleDetailedChange(value.includes(DETAILED))}
            >
              <ToggleGroup.Item
                value={DETAILED}
                icon='ph--article--regular'
                iconOnly
                label={t('schema.detailed.label')}
                data-testid='explorer.schema-detailed'
              />
            </Toolbar.ToggleGroup>
            <OptionPicker
              fixed
              items={scopes}
              value={scope}
              onValueChange={handleScopeChange}
              label={t('type-scope.label')}
              data-testid='explorer.type-scope'
            />
          </Toolbar.Root>
        </Panel.Header>
      )}
      <Panel.Body>
        <SpaceSchema
          db={db}
          scope={scope}
          classNames='dx-base-surface h-full'
          home={home}
          search={search}
          view={view.schema}
          onViewChange={handleSchemaChange}
          detailed={view.detailed}
          onDetailedChange={setDetailed}
          layer={layer}
          operations={operations}
          onOpen={handleOpen}
          onSelect={handleSelect}
        />
      </Panel.Body>
    </Panel.Root>
  );
};

OntologyArticle.displayName = 'OntologyArticle';
