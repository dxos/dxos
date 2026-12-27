//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as Select from '@dxos/react-ui/Select';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { CHOICES, GROUPS, useChoice } from './choices.ts';

type CompareColumnProps = { name: string; defaultValue: string };

const CompareColumn = ({ name, defaultValue }: CompareColumnProps) => {
  const { value, setValue, View } = useChoice(defaultValue);
  return (
    <Panel.Root classNames='min-w-0 bg-base-surface' data-testid={`compare-${name}`}>
      <Panel.Header>
        <Toolbar.Root>
          <Select.Root items={CHOICES} value={[value]} onValueChange={({ value: [next] }) => next && setValue(next)}>
            <Select.Trigger aria-label={`Component on the ${name}`} data-testid={`compare-${name}.select`} />
            <Select.Content>
              {GROUPS.map(({ label, items }) => (
                <Select.ItemGroup key={label}>
                  <Select.ItemGroupLabel>{label}</Select.ItemGroupLabel>
                  {items.map((item) => (
                    <Select.Item key={item.value} item={item} />
                  ))}
                </Select.ItemGroup>
              ))}
            </Select.Content>
          </Select.Root>
        </Toolbar.Root>
      </Panel.Header>
      {/* One bounded cell: some containers take their height from the parent, and would otherwise grow past the panel. */}
      <Panel.Body classNames='grid grid-cols-1 grid-rows-1'>{View && <View key={value} />}</Panel.Body>
    </Panel.Root>
  );
};

export type ShowcaseCompareProps = { left?: string; right?: string };

/** Any two containers side by side over the same companies and the same selection. */
export const ShowcaseCompare = ({ left = 'ordered-list', right = 'graph-force' }: ShowcaseCompareProps) => (
  <div className='dx-fill grid grid-cols-2 gap-1 bg-deck-surface'>
    <CompareColumn name='left' defaultValue={left} />
    <CompareColumn name='right' defaultValue={right} />
  </div>
);
