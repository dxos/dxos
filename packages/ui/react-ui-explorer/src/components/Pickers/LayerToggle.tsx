//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Hooks from '@dxos/react-ui/Hooks';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { translationKey } from '#translations';

import { type SchemaGraphLayer } from '../SchemaBrowser/index.ts';

/** What the lines of a schema may be, with the icon of each. */
const LAYERS: { value: SchemaGraphLayer; icon: string }[] = [
  { value: 'semantic', icon: 'ph--share-network--regular' },
  { value: 'kinetic', icon: 'ph--function--regular' },
];

export type LayerToggleProps = {
  value: SchemaGraphLayer;
  onValueChange: (value: SchemaGraphLayer) => void;
};

/** A toolbar's toggle between a schema joined by relations and one joined by operations. */
export const LayerToggle = ({ value, onValueChange }: LayerToggleProps) => {
  const { t } = Hooks.useTranslation(translationKey);
  return (
    <Toolbar.ToggleGroup
      type='single'
      value={value}
      onValueChange={(next) => {
        const layer = LAYERS.find((layer) => layer.value === next)?.value;
        // One of the two is always on, so pressing the one that is on changes nothing.
        if (layer) {
          onValueChange(layer);
        }
      }}
    >
      {LAYERS.map(({ value, icon }) => (
        <ToggleGroup.Item
          key={value}
          value={value}
          icon={icon}
          iconOnly
          label={t(`schema.layer.${value}.label`)}
          data-testid={`explorer.layer.${value}`}
        />
      ))}
    </Toolbar.ToggleGroup>
  );
};

LayerToggle.displayName = 'LayerToggle';
