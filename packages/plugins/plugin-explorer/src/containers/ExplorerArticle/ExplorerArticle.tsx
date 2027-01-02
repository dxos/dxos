//
// Copyright 2023 DXOS.org
//

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as TypeOptions from '@dxos/app-toolkit/TypeOptions';
import { type Database, Entity, Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import {
  type BrowserState,
  type ExplorerArticleVariant,
  GraphQuery,
  ObjectNavigatorView,
  OptionPicker,
  VARIANTS,
  Visualization,
  isVariant,
} from '@dxos/react-ui-explorer';
import { type TreeNode } from '@dxos/react-ui-graph';
import { useQueryBuilder } from '@dxos/react-ui-query';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { DxAnchorActivate } from '@dxos/ui-types';
import '@dxos/react-ui-graph/styles/graph.css';

import { useExplorerViewState, useGraphModel, useNeighborhoodModel } from '#hooks';
import { type Graph } from '#types';

import { ExplorerNamespace } from '../../namespace.ts';
import { SpaceBrowser } from './SpaceBrowser.tsx';

/**
 * The article's views: the SVG layouts, the navigator, which renders cards rather than a projector, and the browser,
 * which lists the objects in columns.
 */
export type ExplorerArticleView = ExplorerArticleVariant | 'navigator' | 'browser';

const NAVIGATOR_VIEW = { value: 'navigator', icon: 'ph--cube--regular', label: 'Navigator' } as const;

const BROWSER_VIEW = { value: 'browser', icon: 'ph--columns--regular', label: 'Browser' } as const;

const VIEWS = [BROWSER_VIEW, NAVIGATOR_VIEW, ...VARIANTS];

const LOCAL = 'local';

const isView = (value: unknown): value is ExplorerArticleView =>
  value === NAVIGATOR_VIEW.value || value === BROWSER_VIEW.value || isVariant(value);

export type ExplorerArticleProps = AppSurface.ObjectArticleProps<Graph.Graph> & {
  /** The database to explore, for a graph that is stored in none. */
  db?: Database.Database;
  /** Keys the view state that is kept, for a graph whose own id does not last. */
  viewStateId?: string;
  /** The object the navigator is centred on, and whose part of the graph is shown until the viewer asks for all of it. */
  focus?: string;
  /** Fits a pane one column wide: no query, the browser a column at a time, the navigator's columns running down. */
  compact?: boolean;
};

export const ExplorerArticle = ({
  role,
  subject,
  attendableId,
  variant,
  db: dbProp,
  viewStateId,
  focus: focusProp,
  compact,
}: ExplorerArticleProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const [graph] = useObject(subject);
  // The saved query decides which objects are in the graph; a typed query only greys out the rest.
  const saved = useQueryBuilder(graph?.query.raw);
  const db = dbProp ?? (graph && Obj.getDatabase(graph));
  const spaceModel = useGraphModel(db, saved);
  // Beside an object the graph is the object's own part of the space until the viewer asks for all of it.
  const [local, setLocal] = useState(true);
  const model = useNeighborhoodModel(spaceModel, local ? focusProp : undefined);
  const [matches, setMatches] = useState<ReadonlySet<string>>();

  const [view, updateView] = useExplorerViewState(viewStateId ?? attendableId ?? Entity.getURI(subject));
  const setSelected = useCallback(
    (selected: ExplorerArticleView) => updateView((state) => ({ ...state, view: selected })),
    [updateView],
  );
  const selected: ExplorerArticleView = isView(view.view) ? view.view : isView(variant) ? variant : 'force';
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

  const handleBrowserChange = useCallback(
    (browser: BrowserState | undefined) => updateView((state) => ({ ...state, browser })),
    [updateView],
  );
  // A searched object opens in the navigator, the one view that centers on a single object.
  const [focus, setFocus] = useState<string | undefined>(focusProp);
  useEffect(() => setFocus(focusProp), [focusProp]);
  const handleSearchSelect = useCallback(
    (id: string) => {
      setFocus(id);
      setSelected('navigator');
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

  // Each view goes back to how it opens: the browser on its first column, a layout laid out again.
  const [home, setHome] = useState(0);
  const handleHome = useCallback(() => {
    setHome((count) => count + 1);
    setFocus(focusProp);
    updateView(({ browser, ...state }) => state);
  }, [updateView, focusProp]);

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
            {/* The browser lists the space's objects by type, which no one object narrows. */}
            {focusProp && selected !== 'browser' && (
              <Toolbar.ToggleGroup
                type='multiple'
                value={local ? [LOCAL] : []}
                onValueChange={(value) => setLocal(value.includes(LOCAL))}
              >
                <ToggleGroup.Item
                  value={LOCAL}
                  icon='ph--crosshair-simple--regular'
                  iconOnly
                  label={t('local.label')}
                  data-testid='explorer.local'
                />
              </Toolbar.ToggleGroup>
            )}
            {/* A query over objects does not narrow the columns, and a pane one column wide has no room for one. */}
            {selected === 'browser' || compact ? (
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
            <OptionPicker
              fixed
              items={views}
              value={selected}
              onValueChange={handleVariantChange}
              label={t('view.label')}
              data-testid='explorer.view'
            />
          </Toolbar.Root>
        </Panel.Header>
      )}
      {selected === 'browser' ? (
        <Panel.Body>
          <SpaceBrowser
            key={home}
            db={db}
            layout={compact ? 'column' : undefined}
            typename={view.browsed}
            classNames='dx-base-surface h-full'
            state={view.browser}
            onStateChange={handleBrowserChange}
          />
        </Panel.Body>
      ) : selected === 'navigator' ? (
        <Panel.Body>
          <ObjectNavigatorView
            classNames='dx-base-surface h-full'
            model={model}
            focus={focus}
            flow={compact ? 'down' : undefined}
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
            isListed={TypeOptions.isUserObject}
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
