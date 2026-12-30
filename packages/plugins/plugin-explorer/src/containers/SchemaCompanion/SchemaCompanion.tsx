//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useMemo } from 'react';

import { type Database, Obj, Type } from '@dxos/echo';
import { SchemaBrowser, countTypes, shortTypename } from '@dxos/react-ui-explorer';
import * as Button from '@dxos/react-ui/Button';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import {
  TYPE_SCOPES,
  type TypeScope,
  getBrowsedTypename,
  useExplorerViewState,
  useOpenCompanion,
  useSpaceTypes,
} from '#hooks';

import { OBJECTS_COMPANION } from '../../constants.ts';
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
 * The schema browser in a pane beside a plank: the type of the object that is open, or the one the explorer is on,
 * between the types joined to it.
 */
export const SchemaCompanion = ({ role = 'article', attendableId, subject, db: dbProp }: SchemaCompanionProps) => {
  const { t } = Hooks.useTranslation(ExplorerNamespace.key);
  const db = dbProp ?? (subject && Obj.getDatabase(subject));
  const [view, updateView] = useExplorerViewState(attendableId);
  const scope: TypeScope = TYPE_SCOPES.find((scope) => scope === view.scope) ?? 'populated';
  const types = useSpaceTypes(db, { scope });
  const counts = useAtomValue(useMemo(() => (db ? countTypes(db) : NO_COUNTS), [db]));
  const selected = getBrowsedTypename(view) ?? (subject && Obj.getTypename(subject));
  const openCompanion = useOpenCompanion(attendableId);

  const handleSelect = useCallback(
    // The columns that were kept belong to the type the browser was on.
    (typename: string) => updateView(({ browser, ...state }) => ({ ...state, browsed: typename })),
    [updateView],
  );
  const handleOpen = useCallback(
    (typename: string) => {
      handleSelect(typename);
      openCompanion(OBJECTS_COMPANION);
    },
    [handleSelect, openCompanion],
  );
  // Beside the explorer the two browsers change places; beside an object there is no schema in the plank to swap with.
  const handleSwap = useCallback(() => {
    updateView((state) => ({ ...state, view: 'schema' }));
    openCompanion(OBJECTS_COMPANION);
  }, [updateView, openCompanion]);

  const items = useMemo(
    () =>
      types.map((type) => {
        const typename = Type.getTypename(type);
        return { value: typename, label: shortTypename(typename) };
      }),
    [types],
  );

  if (!db) {
    return null;
  }

  return (
    <Panel.Root role={role}>
      <Panel.Header>
        <Toolbar.Root>
          <Select.Root
            items={items}
            value={selected && items.some(({ value }) => value === selected) ? [selected] : []}
            onValueChange={({ value }) => value[0] && handleSelect(value[0])}
          >
            <Select.Trigger
              classNames='grow'
              aria-label={t('schema-companion.type.label')}
              placeholder={t('schema-companion.type.placeholder')}
              data-testid='explorer.schema-companion.type'
            />
            <Select.Content>
              {items.map((item) => (
                <Select.Item key={item.value} item={item} />
              ))}
            </Select.Content>
          </Select.Root>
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
        <SchemaBrowser
          layout='column'
          classNames='dx-base-surface h-full'
          types={types}
          counts={counts}
          selected={selected}
          onSelect={handleSelect}
          onOpen={handleOpen}
        />
      </Panel.Body>
    </Panel.Root>
  );
};

SchemaCompanion.displayName = 'SchemaCompanion';
