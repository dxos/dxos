//
// Copyright 2023 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { type Database, Entity, Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import { type BrowserState, HypercubeView, type SchemaBrowserView } from '@dxos/react-ui-explorer';
import { type TreeNode } from '@dxos/react-ui-graph';
import { useQueryBuilder } from '@dxos/react-ui-query';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Icon from '@dxos/react-ui/Icon';
import * as Input from '@dxos/react-ui/Input';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { DxAnchorActivate } from '@dxos/ui-types';
import '@dxos/react-ui-graph/styles/graph.css';

import { type ExplorerArticleVariant, GraphQuery, VARIANTS, Visualization, isVariant } from '#components';
import { TYPE_SCOPES, type TypeScope, useExplorerViewState, useGraphModel, useOpenCompanion } from '#hooks';
import { type Graph } from '#types';

import { OBJECTS_COMPANION, SCHEMA_COMPANION } from '../../constants.ts';
import { ExplorerNamespace } from '../../namespace.ts';
import { SpaceBrowser } from './SpaceBrowser.tsx';
import { SpaceSchema } from './SpaceSchema.tsx';

/**
 * The article's views: the SVG layouts, the hypercube, which renders cards rather than a projector, the schema, which
 * draws the types of the space rather than its objects, and the browser, which lists the objects in columns.
 */
export type ExplorerArticleView = ExplorerArticleVariant | 'hypercube' | 'schema' | 'browser';

const HYPERCUBE_VIEW = { value: 'hypercube', icon: 'ph--cube--regular', label: 'Hypercube' } as const;

const SCHEMA_VIEW = { value: 'schema', icon: 'ph--tree-structure--regular', label: 'Ontology' } as const;

const BROWSER_VIEW = { value: 'browser', icon: 'ph--columns--regular', label: 'Browser' } as const;

/** The one item of the toggle that makes the schema's boxes list their fields. */
const DETAILED = 'detailed';

const SCOPE_ICONS: Record<TypeScope, string> = {
  populated: 'ph--funnel--regular',
  user: 'ph--user--regular',
  all: 'ph--asterisk--regular',
};

const VIEWS = [SCHEMA_VIEW, BROWSER_VIEW, HYPERCUBE_VIEW, ...VARIANTS];

const isView = (value: unknown): value is ExplorerArticleView =>
  value === HYPERCUBE_VIEW.value || value === SCHEMA_VIEW.value || value === BROWSER_VIEW.value || isVariant(value);

export type ExplorerArticleProps = AppSurface.ObjectArticleProps<Graph.Graph> & {
  /** The database to explore, for a graph that is stored in none. */
  db?: Database.Database;
  /** Keys the view state that is kept, for a graph whose own id does not last. */
  viewStateId?: string;
};

export const ExplorerArticle = ({
  role,
  subject,
  attendableId,
  variant,
  db: dbProp,
  viewStateId,
}: ExplorerArticleProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const [graph] = useObject(subject);
  // The saved query decides which objects are in the graph; a typed query only greys out the rest.
  const saved = useQueryBuilder(graph?.query.raw);
  const db = dbProp ?? (graph && Obj.getDatabase(graph));
  const model = useGraphModel(db, saved);
  const [matches, setMatches] = useState<ReadonlySet<string>>();

  const [view, updateView] = useExplorerViewState(viewStateId ?? Entity.getURI(subject));
  const setSelected = useCallback(
    (selected: ExplorerArticleView) => updateView((state) => ({ ...state, view: selected })),
    [updateView],
  );
  const selected: ExplorerArticleView = isView(view.view) ? view.view : isView(variant) ? variant : 'schema';
  // A variant that is asked for afterwards is shown; the one the article opens with gives way to what was kept.
  const variantRef = useRef(variant);
  useEffect(() => {
    if (variantRef.current !== variant) {
      variantRef.current = variant;
      if (isView(variant)) {
        setSelected(variant);
      }
    }
  }, [variant, setSelected]);

  const views = useMemo(
    () =>
      VIEWS.map(({ value, icon, label }) => ({
        value,
        icon,
        label: t(`view.${value}.label`, { defaultValue: label }),
      })),
    [t],
  );
  const handleVariantChange = useCallback(
    (value: string) => {
      if (isView(value)) {
        setSelected(value);
      }
    },
    [setSelected],
  );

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
  const handleBrowse = useCallback(
    // The columns that were kept belong to the type the browser was on.
    (typename: string) => updateView(({ browser, ...state }) => ({ ...state, browsed: typename, view: 'browser' })),
    [updateView],
  );
  const handleTypeSelect = useCallback(
    // The columns that were kept belong to the type the browser was on.
    (typename: string) => updateView(({ browser, ...state }) => ({ ...state, browsed: typename })),
    [updateView],
  );
  // The schema and the objects change places: the one the article shows goes beside it, and the other comes in.
  const openCompanion = useOpenCompanion(attendableId);
  const handleSwap = useCallback(() => {
    const toObjects = selected === 'schema';
    setSelected(toObjects ? 'browser' : 'schema');
    openCompanion(toObjects ? SCHEMA_COMPANION : OBJECTS_COMPANION);
  }, [selected, setSelected, openCompanion]);
  const handleBrowserChange = useCallback(
    (browser: BrowserState | undefined) => updateView((state) => ({ ...state, browser })),
    [updateView],
  );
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

  // A searched object opens in the hypercube, the one view that centers on a single object.
  const [focus, setFocus] = useState<string>();
  const handleSearchSelect = useCallback(
    (id: string) => {
      setFocus(id);
      setSelected('hypercube');
    },
    [setSelected],
  );

  // Dismiss the preview popover. The eid/label/trigger fields are placeholders ignored on
  // `state: false`.
  const handleDismiss = useCallback(() => {
    document.defaultView?.dispatchEvent(
      new DxAnchorActivate({ eid: '', label: '', trigger: document.body, state: false }),
    );
  }, []);

  const handleHover = useCallback((node: TreeNode | null, event?: MouseEvent) => {
    // Pointer left the node/label: keep the popover open so it can be hovered/interacted with.
    // The popover is dismissed only on an explicit click on the component surface (handleDismiss).
    if (!node || !event) {
      return;
    }
    const obj = node.data;
    if (!obj || !Obj.isObject(obj)) {
      return;
    }
    const eid = Obj.getURI(obj);
    if (!eid) {
      return;
    }

    const target = event.target as HTMLElement;
    target.dispatchEvent(
      new DxAnchorActivate({
        eid,
        kind: 'card',
        trigger: target,
        label: Obj.getLabel(obj) ?? eid,
      }),
    );
  }, []);

  // Each view goes back to how it opens: the diagram fitted, the browser on its first column, a layout laid out again.
  const [home, setHome] = useState(0);
  const [search, setSearch] = useState('');
  const handleHome = useCallback(() => {
    setHome((count) => count + 1);
    setSearch('');
    setFocus(undefined);
    updateView(({ browser, ...state }) => state);
  }, [updateView]);

  const showToolbar = role === AppSurface.Article.role;

  if (!db || !model) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      {showToolbar && (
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
            {/* A query over objects narrows neither the types nor the columns; the types have a search of their own. */}
            {selected === 'schema' ? (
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
            ) : selected === 'browser' ? (
              <Toolbar.Spacer />
            ) : (
              <GraphQuery
                key={home}
                db={db}
                model={model}
                value={graph?.query.raw}
                onMatchesChange={setMatches}
                onSelect={handleSearchSelect}
              />
            )}
            <Select.Root items={views} value={[selected]} onValueChange={({ value }) => handleVariantChange(value[0])}>
              <Select.Trigger aria-label={t('view.label')} data-testid='explorer.view' />
              <Select.Content>
                {views.map((item) => (
                  <Select.Item key={item.value} item={item} />
                ))}
              </Select.Content>
            </Select.Root>
            {(selected === 'schema' || selected === 'browser') && (
              <Button.Root
                variant='ghost'
                iconOnly
                icon='ph--swap--regular'
                label={t('swap.label')}
                data-testid='explorer.swap'
                onClick={handleSwap}
              />
            )}
            {selected === 'schema' && (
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
            )}
            {selected === 'schema' && (
              <Select.Root items={scopes} value={[scope]} onValueChange={({ value }) => handleScopeChange(value[0])}>
                <Select.Trigger aria-label={t('type-scope.label')} data-testid='explorer.type-scope' />
                <Select.Content>
                  {scopes.map((item) => (
                    <Select.Item key={item.value} item={item} />
                  ))}
                </Select.Content>
              </Select.Root>
            )}
          </Toolbar.Root>
        </Panel.Header>
      )}
      {selected === 'schema' ? (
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
            onOpen={handleBrowse}
            onSelect={handleTypeSelect}
          />
        </Panel.Body>
      ) : selected === 'browser' ? (
        <Panel.Body>
          <SpaceBrowser
            key={home}
            db={db}
            typename={view.browsed}
            classNames='dx-base-surface h-full'
            state={view.browser}
            onStateChange={handleBrowserChange}
          />
        </Panel.Body>
      ) : selected === 'hypercube' ? (
        <Panel.Body>
          <HypercubeView
            classNames='dx-base-surface h-full'
            model={model}
            focus={focus}
            highlight={matches}
            onFocusChange={setFocus}
          />
        </Panel.Body>
      ) : (
        <Panel.Body asChild>
          <Visualization.Root
            key={home}
            classNames='dx-base-surface'
            variant={selected}
            model={model}
            highlight={matches}
            onSurfaceClick={handleDismiss}
          >
            <Visualization.Graph onNodeHover={handleHover} />
            <Visualization.TypeFilter />
          </Visualization.Root>
        </Panel.Body>
      )}
    </Panel.Root>
  );
};

ExplorerArticle.displayName = 'ExplorerArticle';
