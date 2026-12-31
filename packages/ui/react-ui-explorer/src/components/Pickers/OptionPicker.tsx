//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Select from '@dxos/react-ui/Select';
import type * as Util from '@dxos/react-ui/Util';
import { type Hue } from '@dxos/ui-types';

/** One choice of a picker. */
export type PickerOption = {
  value: string;
  label: string;
  icon?: string;
  iconHue?: Hue;
};

/** Choices under one heading. */
export type PickerGroup = {
  key: string;
  label: string;
  items: PickerOption[];
};

export type OptionPickerProps = Util.ThemedClassName<{
  /** The choices, where they are one list. */
  'items'?: PickerOption[];
  /** The choices under headings, in place of `items`. */
  'groups'?: PickerGroup[];
  /** The value that is chosen; none shows the placeholder. */
  'value'?: string;
  'onValueChange': (value: string) => void;
  /** Names the picker to a screen reader. */
  'label': string;
  'placeholder'?: string;
  /** Keeps the width of the widest choice, so the toolbar does not move as the choice changes. */
  'fixed'?: boolean;
  'data-testid'?: string;
}>;

/** The one select the explorer's toolbars use to pick a type, a view or a scope. */
export const OptionPicker = ({
  classNames,
  items,
  groups,
  value,
  onValueChange,
  label,
  placeholder,
  fixed,
  'data-testid': testId,
}: OptionPickerProps) => {
  const all = groups ? groups.flatMap(({ items }) => items) : (items ?? []);
  return (
    <Select.Root
      classNames={classNames}
      items={all}
      value={value === undefined ? [] : [value]}
      onValueChange={({ value: [next] }) => next !== undefined && onValueChange(next)}
    >
      <Select.Trigger
        fixed={fixed}
        classNames={fixed ? undefined : 'w-full'}
        aria-label={label}
        placeholder={placeholder}
        data-testid={testId}
      />
      <Select.Content>
        {groups
          ? groups.map(({ key, label, items }) => (
              <Select.ItemGroup key={key}>
                <Select.ItemGroupLabel>{label}</Select.ItemGroupLabel>
                {items.map((item) => (
                  <Select.Item key={item.value} item={item} />
                ))}
              </Select.ItemGroup>
            ))
          : all.map((item) => <Select.Item key={item.value} item={item} />)}
      </Select.Content>
    </Select.Root>
  );
};

OptionPicker.displayName = 'OptionPicker';
