//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useState } from 'react';

import { Obj } from '@dxos/echo';
import * as Combobox from '@dxos/react-ui/Combobox';
import { type SpaceGraphModel } from '@dxos/schema';
import { type ThemedClassName } from '@dxos/ui-types';

import { objectStyle } from '../HypercubeView/index.ts';
import { shortTypename } from '../Visualization/index.ts';

export type GraphSearchProps = ThemedClassName<{
  model: SpaceGraphModel;
  placeholder?: string;
  /** Called with the id of the object picked from the suggestions. */
  onSelect: (id: string) => void;
}>;

/** A search field over the graph's objects that suggests matches by label or type as the user types. */
export const GraphSearch = ({ classNames, model, placeholder, onSelect }: GraphSearchProps) => {
  const [graph, setGraph] = useState(model.graph);
  useEffect(() => model.subscribe((_, graph) => setGraph(graph), true), [model]);

  const items = useMemo<Combobox.Option[]>(
    () =>
      graph.nodes.flatMap((node) => {
        const object = node.data.object;
        if (node.type !== 'object' || !object) {
          return [];
        }
        const { icon, hue } = objectStyle(object);
        const typename = Obj.getTypename(object);
        return [
          {
            value: node.id,
            label: node.data.label,
            detail: typename && shortTypename(typename),
            icon,
            iconHue: hue,
          },
        ];
      }),
    [graph],
  );

  const [query, setQuery] = useState('');

  return (
    <Combobox.Root
      items={items}
      // Held empty so the field stays a search box rather than showing the last pick.
      value={[]}
      onValueChange={({ value: [id] }) => {
        if (id) {
          setQuery('');
          onSelect(id);
        }
      }}
      inputValue={query}
      onInputValueChange={({ inputValue }) => setQuery(inputValue)}
    >
      <Combobox.Control classNames={classNames} data-testid='explorer.search'>
        <Combobox.Input placeholder={placeholder} />
      </Combobox.Control>
      <Combobox.Content />
    </Combobox.Root>
  );
};
