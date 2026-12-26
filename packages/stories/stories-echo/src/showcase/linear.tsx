//
// Copyright 2026 DXOS.org
//

import React, { useMemo, useState } from 'react';

import { Listbox, OrderedList, Picker, StatusList, type StatusListStatus } from '@dxos/react-ui-list';
import { SearchList, useSearchListResults } from '@dxos/react-ui-search';
import * as Layout from '@dxos/react-ui/Layout';
import * as UiListbox from '@dxos/react-ui/Listbox';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Typography from '@dxos/react-ui/Typography';

import { type Company, type CompanyStatus, useShowcase } from './ShowcaseProvider.tsx';

export const COMPANY_ICON = 'ph--building-office--regular';

const toOption = ({ id, name, description }: Company): UiListbox.Option => ({
  value: id,
  label: name,
  icon: COMPANY_ICON,
  description,
});

/** `Listbox` from `react-ui`: rows with an icon, a description and a check. */
export const ListboxView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const value = useMemo(() => (selected ? [selected] : []), [selected]);
  const items = useMemo(() => companies.map(toOption), [companies]);
  return (
    <UiListbox.Root items={items} value={value} onValueChange={([id]) => onSelect(id)}>
      <UiListbox.Viewport>
        <UiListbox.Content aria-label='Companies'>
          {items.map((item) => (
            <UiListbox.Item key={item.value} item={item}>
              <UiListbox.ItemIcon />
              <UiListbox.ItemText />
              <UiListbox.ItemDescription />
              <UiListbox.ItemIndicator />
            </UiListbox.Item>
          ))}
        </UiListbox.Content>
      </UiListbox.Viewport>
    </UiListbox.Root>
  );
};

/** `Listbox` from `react-ui-list`: one row, addressed by id. */
export const SelectListView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const items = useMemo(() => companies.map(toOption), [companies]);
  return (
    <Listbox.Root items={items} value={selected} onValueChange={onSelect} onDeselect={() => onSelect(undefined)}>
      <Listbox.Viewport>
        <Listbox.Content aria-label='Companies'>
          {items.map(({ value }) => (
            <Listbox.Item key={value} id={value} />
          ))}
        </Listbox.Content>
      </Listbox.Viewport>
    </Listbox.Root>
  );
};

const getName = ({ name }: Company) => name;

/** `OrderedList`: rows reorder by their handle and open to their detail. */
export const OrderedListView = () => {
  const { companies, selected, onSelect, onMove } = useShowcase();
  const [open, setOpen] = useState<string>();
  return (
    <OrderedList.Root items={companies} getLabel={getName} value={selected} onValueChange={onSelect} onMove={onMove}>
      {({ items }) => (
        <OrderedList.Viewport>
          <OrderedList.Content aria-label='Companies'>
            {items.map(({ id, description }) => (
              <OrderedList.Item
                key={id}
                id={id}
                open={open === id}
                onOpenChange={(open) => setOpen(open ? id : undefined)}
              >
                <OrderedList.DragHandle />
                <OrderedList.ItemText />
                <OrderedList.Detail>
                  <Typography.Text>{description}</Typography.Text>
                </OrderedList.Detail>
              </OrderedList.Item>
            ))}
          </OrderedList.Content>
        </OrderedList.Viewport>
      )}
    </OrderedList.Root>
  );
};

/** `Picker`: the caller filters, and the input keeps focus while the arrow keys move the highlight. */
export const PickerView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const [query, setQuery] = useState('');
  const matches = companies.filter(({ name }) => name.toLowerCase().includes(query.toLowerCase()));
  const picked = companies.find(({ id }) => id === selected);
  return (
    <Picker.Root>
      <Panel.Root>
        <Panel.Header>
          <Picker.Input placeholder={picked?.name ?? 'Pick a company'} value={query} onValueChange={setQuery} />
        </Panel.Header>
        <Panel.Body asChild>
          <ScrollArea.Root orientation='vertical'>
            <ScrollArea.Viewport>
              <Picker.List>
                {matches.map(({ id, name }) => (
                  <Picker.Item key={id} value={id} onSelect={() => onSelect(id)}>
                    {name}
                  </Picker.Item>
                ))}
              </Picker.List>
            </ScrollArea.Viewport>
          </ScrollArea.Root>
        </Panel.Body>
      </Panel.Root>
    </Picker.Root>
  );
};

/** `SearchList`: a picker with a fuzzy search over the name, the description and the people. */
export const SearchListView = () => {
  const { companies, selected, onSelect } = useShowcase();
  const { results, handleSearch } = useSearchListResults({
    items: companies,
    extract: ({ name, description, people }) => [name, description, ...people.map(({ name }) => name)].join(' '),
  });
  return (
    <SearchList.Root onSearch={handleSearch}>
      <Panel.Root>
        <Panel.Header>
          <SearchList.Input placeholder='Search companies and people' />
        </Panel.Header>
        <Panel.Body asChild>
          <SearchList.Content>
            <SearchList.Viewport>
              {results.map(({ id, name, people }) => (
                <SearchList.Item
                  key={id}
                  value={id}
                  label={name}
                  icon={COMPANY_ICON}
                  suffix={people.map(({ name }) => name).join(', ')}
                  checked={selected === id}
                  onSelect={() => onSelect(id)}
                />
              ))}
              {results.length === 0 && <SearchList.Empty />}
            </SearchList.Viewport>
          </SearchList.Content>
        </Panel.Body>
      </Panel.Root>
    </SearchList.Root>
  );
};

const PROGRESS: Record<CompanyStatus, StatusListStatus> = {
  prospect: 'not-started',
  qualified: 'working',
  active: 'working',
  commit: 'success',
  reject: 'failed',
};

/** `StatusList`: read-only rows, each led by its state. */
export const StatusListView = () => {
  const { companies } = useShowcase();
  return (
    <ScrollArea.Root orientation='vertical'>
      <ScrollArea.Viewport>
        <Layout.Container gutter='sm'>
          <StatusList.Root aria-label='Companies'>
            {companies.map(({ id, name, status, statusTitle }) => (
              <StatusList.Item key={id} status={PROGRESS[status]} statusLabel={statusTitle}>
                {name}
              </StatusList.Item>
            ))}
          </StatusList.Root>
        </Layout.Container>
      </ScrollArea.Viewport>
    </ScrollArea.Root>
  );
};
