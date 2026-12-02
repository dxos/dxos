//
// Copyright 2026 DXOS.org
//

import React, { useMemo } from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Listbox from '@dxos/react-ui/Listbox';
import * as Popover from '@dxos/react-ui/Popover';

import { percent } from './format.ts';

export type FilterOption = {
  readonly id: string;
  readonly label: string;
  readonly weight: number;
  readonly selected: boolean;
};

export type FilterPopoverProps = {
  label: string;
  icon: string;
  options: readonly FilterOption[];
  testId: string;
  /** Called with the new selection; `undefined` restores the default. */
  onChange: (selected: ReadonlySet<string> | undefined) => void;
  resetLabel: string;
};

/** A multi-select filter: a trigger that names the selection, and a popover listing each option with its weight. */
export const FilterPopover = ({ label, icon, options, testId, onChange, resetLabel }: FilterPopoverProps) => {
  const rows = useMemo(
    () => options.map((option) => ({ option, item: { value: option.id, label: option.label } })),
    [options],
  );
  const items = useMemo(() => rows.map(({ item }) => item), [rows]);
  const selected = options.filter((option) => option.selected).map((option) => option.id);

  return (
    <Popover.Root>
      <Popover.Trigger asChild>
        <Button.Root
          variant='ghost'
          icon={icon}
          label={selected.length === options.length ? label : `${label} (${selected.length}/${options.length})`}
          data-testid={`${testId}.trigger`}
        />
      </Popover.Trigger>
      <Popover.Content data-testid={testId}>
        <Popover.Header>
          <Popover.Title>{label}</Popover.Title>
          <Popover.CloseTrigger />
        </Popover.Header>
        <Listbox.Root
          items={items}
          selectionMode='multiple'
          value={selected}
          onValueChange={(value) => onChange(new Set(value))}
        >
          <Listbox.Content aria-label={label} classNames='min-w-56'>
            {rows.map(({ option, item }) => (
              <Listbox.Item key={option.id} item={item} data-testid={`${testId}.option`}>
                <Listbox.ItemIndicator />
                <Listbox.ItemText />
                <span className='text-xs text-description tabular-nums'>
                  {percent(option.weight, { signed: false })}
                </span>
              </Listbox.Item>
            ))}
          </Listbox.Content>
        </Listbox.Root>
        <Button.Root variant='ghost' label={resetLabel} onClick={() => onChange(undefined)} />
      </Popover.Content>
    </Popover.Root>
  );
};
