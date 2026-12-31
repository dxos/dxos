//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo } from 'react';

import { type Database, Obj, Type } from '@dxos/echo';
import {
  LayerToggle,
  SchemaGraph,
  type SchemaGraphLayer,
  TypePicker,
  countTypes,
  createSchemaModel,
  getLargestType,
} from '@dxos/react-ui-explorer';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import {
  TYPE_SCOPES,
  type TypeScope,
  getBrowsedTypename,
  useExplorerViewState,
  useOntologyLayer,
  useOpenCompanion,
  useOperationSignatures,
  useSpaceTypes,
} from '#hooks';

import { DATABASE_COMPANION } from '../../constants.ts';
import { ExplorerNamespace } from '../../namespace.ts';

const NO_COUNTS: Atom.Atom<Readonly<Record<string, number>>> = Atom.make({});

export type SchemaCompanionProps = {
  role?: string;
  /** The plank the companion is beside, whose place in the explorer it shares. */
  attendableId?: string;
  /** The object the plank shows, whose type the companion opens on; none beside a space's explorer. */
  subject?: Obj.Unknown;
  /** The database to read, where there is no object to take it from. */
  db?: Database.Database;
};

/**
 * The schema in a pane beside a plank: the type of the object that is open, or the one the explorer is on, with the
 * types joined to it above and below.
 */
export const SchemaCompanion = ({ role = 'article', attendableId, subject, db: dbProp }: SchemaCompanionProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const db = dbProp ?? (subject && Obj.getDatabase(subject));
  const [view, updateView] = useExplorerViewState(attendableId);
  const scope: TypeScope = TYPE_SCOPES.find((scope) => scope === view.scope) ?? 'populated';
  const types = useSpaceTypes(db, { scope });
  const counts = useAtomValue(useMemo(() => (db ? countTypes(db) : NO_COUNTS), [db]));
  // Where nothing is chosen the browser beside it is on the type with the most objects.
  const selected = getBrowsedTypename(view) ?? (subject ? Obj.getTypename(subject) : getLargestType(types, counts));
  const openCompanion = useOpenCompanion(attendableId);

  const handleSelect = useCallback(
    // The columns that were kept belong to the type the browser was on.
    (typename: string) => updateView(({ browser, ...state }) => ({ ...state, browsed: typename })),
    [updateView],
  );
  const handleOpen = useCallback(
    (typename: string) => {
      handleSelect(typename);
      openCompanion(DATABASE_COMPANION);
    },
    [handleSelect, openCompanion],
  );
  // A relation that is only a line between two types has no box to stand in the middle.
  const boxed = useMemo(() => {
    const typenames = new Set(createSchemaModel(types).entities.map(({ typename }) => typename));
    return types.filter((type) => typenames.has(Type.getTypename(type)));
  }, [types]);

  // The type that was chosen may be one the scope has since left out.
  const known = selected !== undefined && boxed.some((type) => Type.getTypename(type) === selected);

  const [layerState, setLayerState] = useOntologyLayer(attendableId);
  const layer: SchemaGraphLayer = layerState.layer ?? 'semantic';
  const handleLayerChange = useCallback((layer: SchemaGraphLayer) => setLayerState({ layer }), [setLayerState]);
  const operations = useOperationSignatures();

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <Toolbar.Root>
          <TypePicker
            classNames='grow'
            types={boxed}
            value={known ? selected : undefined}
            onValueChange={handleSelect}
            label={t('schema-companion.type.label')}
            placeholder={t('schema-companion.type.placeholder')}
            data-testid='explorer.schema-companion.type'
          />
          <LayerToggle value={layer} onValueChange={handleLayerChange} />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body>
        {known ? (
          <SchemaGraph
            orientation='vertical'
            classNames='dx-base-surface h-full'
            types={types}
            typename={selected}
            layer={layer}
            operations={operations}
            counts={counts}
            onSelect={handleSelect}
            onOpen={handleOpen}
          />
        ) : (
          <Status.Empty classNames='h-full' data-testid='explorer.schema-companion.empty'>
            {t('schema-companion.type.placeholder')}
          </Status.Empty>
        )}
      </Panel.Body>
    </Panel.Root>
  );
};

SchemaCompanion.displayName = 'SchemaCompanion';
