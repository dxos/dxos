//
// Copyright 2026 DXOS.org
//

import React, { type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { type Database, Filter, Obj } from '@dxos/echo';
import { Listbox } from '@dxos/react-ui-list';
import { QueryEditor, type QueryEditorProps } from '@dxos/react-ui-query';
import * as Popover from '@dxos/react-ui/Popover';
import { type SpaceGraphModel } from '@dxos/schema';

import { objectStyle } from '../HypercubeView/index.ts';
import { shortTypename } from '../Visualization/index.ts';

/** Suggestions shown under the field; the rest of the matches stay visible as highlighted nodes. */
const MAX_SUGGESTIONS = 8;

export type GraphQueryProps = {
  db: Database.Database;
  model: SpaceGraphModel;
  /** The graph's saved query; text equal to it highlights nothing. */
  value?: string;
  /** Called with the ids matching the typed query, or `undefined` while nothing is being searched. */
  onMatchesChange: (matches: ReadonlySet<string> | undefined) => void;
  /** Called with the object picked from the suggestions. */
  onSelect: (id: string) => void;
};

/**
 * Ids of the objects matching `filter`, or `undefined` without one. A new filter keeps the previous matches until its
 * query resolves, since a fresh live query reads empty until the index answers and the list would flash closed.
 */
const useSettledMatches = (db: Database.Database, filter: Filter.Any | undefined): ReadonlySet<string> | undefined => {
  const [matches, setMatches] = useState<ReadonlySet<string>>();
  useEffect(() => {
    if (!filter) {
      setMatches(undefined);
      return;
    }

    let active = true;
    let settled = false;
    const query = db.query(filter);
    const update = (objects: readonly Obj.Unknown[]) =>
      active && setMatches(new Set(objects.map((object) => object.id)));
    const unsubscribe = query.subscribe(() => settled && update(query.results));
    void query.run().then((objects) => {
      settled = true;
      update(objects);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [db, filter]);

  return matches;
};

/**
 * The explorer's one search field: a query (free text, `#tag`, `type:`) that greys out non-matching objects in place,
 * with the matching objects suggested underneath so one can be opened directly.
 */
export const GraphQuery = ({ db, model, value, onMatchesChange, onSelect }: GraphQueryProps) => {
  const [graph, setGraph] = useState(model.graph);
  useEffect(() => model.subscribe((_, graph) => setGraph(graph), true), [model]);

  const [text, setText] = useState(value ?? '');
  const [filter, setFilter] = useState<Filter.Any>();
  const searching = text.trim().length > 0 && text !== (value ?? '') && filter !== undefined;
  const matches = useSettledMatches(db, searching ? filter : undefined);
  useEffect(() => onMatchesChange(matches), [matches, onMatchesChange]);

  const items = useMemo(
    () =>
      matches
        ? graph.nodes
            .flatMap((node) => {
              const object = node.data.object;
              if (node.type !== 'object' || !object || !matches.has(node.id)) {
                return [];
              }
              const typename = Obj.getTypename(object);
              return [
                {
                  value: node.id,
                  label: node.data.label,
                  description: typename && shortTypename(typename),
                  ...objectStyle(object),
                },
              ];
            })
            .slice(0, MAX_SUGGESTIONS)
        : [],
    [graph, matches],
  );

  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  const handleChange = useCallback((doc: string) => {
    setText(doc);
    setOpen(true);
  }, []);

  // An unparseable query keeps the last highlight rather than flashing everything back.
  const handleFilterChange = useCallback<NonNullable<QueryEditorProps['onFilterChange']>>(({ filter }) => {
    if (filter) {
      setFilter(filter);
    }
  }, []);

  const handleKeyDown = useCallback((event: KeyboardEvent) => {
    if (event.key === 'ArrowDown') {
      const option = listRef.current?.querySelector<HTMLElement>('[role="option"]');
      if (option) {
        event.preventDefault();
        option.focus();
      }
    } else if (event.key === 'Escape') {
      setOpen(false);
    }
  }, []);

  const handleSelect = useCallback(
    (id: string) => {
      setOpen(false);
      onSelect(id);
    },
    [onSelect],
  );

  return (
    <Popover.Root
      open={open && items.length > 0}
      onOpenChange={({ open }) => setOpen(open)}
      // Flipping swaps the alignment to the far end of the toolbar-wide anchor.
      positioning={{ placement: 'bottom-start', flip: false }}
      // Typing continues in the field; the list takes focus only on ArrowDown.
      autoFocus={false}
    >
      {/* Ark's anchor takes no theme props; the field fills the toolbar's free space. */}
      <Popover.Anchor className='flex-1 min-w-0' onKeyDown={handleKeyDown}>
        <QueryEditor db={db} value={value} onChange={handleChange} onFilterChange={handleFilterChange} />
      </Popover.Anchor>
      <Popover.Content>
        <Listbox.Root items={items} onValueChange={handleSelect} ref={listRef}>
          <Listbox.Content aria-label='Matching objects'>
            {items.map((item) => (
              <Listbox.Item key={item.value} id={item.value}>
                <Listbox.ItemIcon hue={item.hue} />
                <Listbox.ItemText />
                <Listbox.ItemDescription />
              </Listbox.Item>
            ))}
          </Listbox.Content>
        </Listbox.Root>
      </Popover.Content>
    </Popover.Root>
  );
};
