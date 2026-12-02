//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';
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
  const selected = options.filter((option) => option.selected);
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(selected.map((option) => option.id));
    if (checked) {
      next.add(id);
    } else {
      next.delete(id);
    }
    onChange(next);
  };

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
        <ul className='flex flex-col gap-1 min-w-56'>
          {options.map((option) => (
            <li key={option.id} className='flex items-center gap-2 text-sm'>
              <Input.Checkbox
                classNames='grow min-w-0'
                label={<span className='truncate'>{option.label}</span>}
                checked={option.selected}
                onCheckedChange={({ checked }) => toggle(option.id, checked === true)}
                data-testid={`${testId}.option`}
              />
              <span className='text-xs text-description tabular-nums'>{percent(option.weight, { signed: false })}</span>
            </li>
          ))}
        </ul>
        <Button.Root variant='ghost' label={resetLabel} onClick={() => onChange(undefined)} />
      </Popover.Content>
    </Popover.Root>
  );
};
