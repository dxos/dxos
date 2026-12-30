//
// Copyright 2026 DXOS.org
//

import React, { useCallback, useEffect, useState } from 'react';

import { type Database, Obj } from '@dxos/echo';
import { type BrowserState, HypercubeView } from '@dxos/react-ui-explorer';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { getBrowsedTypename, useExplorerViewState, useGraphModel, useOpenCompanion } from '#hooks';

import { SCHEMA_COMPANION } from '../../constants.ts';
import { ExplorerNamespace } from '../../namespace.ts';
import { SpaceBrowser } from '../ExplorerArticle/SpaceBrowser.tsx';

/** The two ways of going from object to object, which stay apart until they are made one. */
const MODES = ['columns', 'hypercube'] as const;
type Mode = (typeof MODES)[number];

const MODE_ICONS: Record<Mode, string> = {
  columns: 'ph--columns--regular',
  hypercube: 'ph--cube--regular',
};

export type ObjectCompanionProps = {
  role?: string;
  /** The plank the companion is beside, whose place in the explorer it shares. */
  attendableId?: string;
  /** The object the plank shows, which the companion opens on; none beside a space's explorer. */
  subject?: Obj.Unknown;
  /** The database to read, where there is no object to take it from. */
  db?: Database.Database;
};

/**
 * The object browser in a pane beside a plank. Beside an object it opens on what the object is linked to; beside the
 * explorer it lists the objects of the type the explorer is on.
 */
export const ObjectCompanion = ({ role = 'article', attendableId, subject, db: dbProp }: ObjectCompanionProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const db = dbProp ?? (subject && Obj.getDatabase(subject));
  const [view, updateView] = useExplorerViewState(attendableId);
  // An object is a place to start from, which the cards have and a list of a type does not.
  const mode: Mode = MODES.find((mode) => mode === view.objects) ?? (subject ? 'hypercube' : 'columns');
  const typename = getBrowsedTypename(view) ?? (subject && Obj.getTypename(subject));
  const openCompanion = useOpenCompanion(attendableId);

  const handleModeChange = useCallback(
    (value: string) => {
      const next = MODES.find((mode) => mode === value);
      if (next) {
        updateView((state) => ({ ...state, objects: next }));
      }
    },
    [updateView],
  );
  const handleBrowserChange = useCallback(
    (browser: BrowserState | undefined) => updateView((state) => ({ ...state, browser })),
    [updateView],
  );
  const handleSwap = useCallback(() => {
    updateView((state) => ({ ...state, view: 'browser' }));
    openCompanion(SCHEMA_COMPANION);
  }, [updateView, openCompanion]);

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.ToggleGroup type='single' value={mode} onValueChange={handleModeChange}>
            {MODES.map((value) => (
              <ToggleGroup.Item
                key={value}
                value={value}
                icon={MODE_ICONS[value]}
                iconOnly
                label={t(`object-companion.${value}.label`)}
                data-testid={`explorer.object-companion.${value}`}
              />
            ))}
          </Toolbar.ToggleGroup>
          <Toolbar.Spacer />
          {!subject && (
            <Button.Root
              variant='ghost'
              iconOnly
              icon='ph--swap--regular'
              label={t('swap.label')}
              data-testid='explorer.swap'
              onClick={handleSwap}
            />
          )}
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {mode === 'columns' ? (
          <SpaceBrowser
            db={db}
            layout='column'
            typename={typename}
            classNames='dx-base-surface h-full'
            state={view.browser}
            onStateChange={handleBrowserChange}
          />
        ) : (
          <ObjectHypercube db={db} subject={subject} />
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

ObjectCompanion.displayName = 'ObjectCompanion';

/** The cards of the space, mounted only while shown, since the model follows every object. */
const ObjectHypercube = ({ db, subject }: { db: Database.Database; subject?: Obj.Unknown }) => {
  const model = useGraphModel(db);
  const [focus, setFocus] = useState(subject?.id);
  // Another object in the plank is another place to start from.
  useEffect(() => setFocus(subject?.id), [subject?.id]);
  if (!model) {
    return null;
  }

  return (
    <HypercubeView
      classNames='dx-base-surface h-full'
      model={model}
      focus={focus}
      flow='down'
      cardMode='compact'
      onFocusChange={setFocus}
    />
  );
};
