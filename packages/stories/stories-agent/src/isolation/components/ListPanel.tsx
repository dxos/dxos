//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Listbox } from '@dxos/react-ui-list';
import * as Panel from '@dxos/react-ui/Panel';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';

/** One row: a leading icon, a title and a description under it. */
export type ListRow = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly icon?: string;
};

export type ListPanelProps = {
  /** The heading; the row count is added to it. */
  title: string;
  rows: readonly ListRow[];
  /** Shown in place of the list while it has no rows. */
  empty: { icon: string; label: string };
  testId: string;
  /** Selection, for a list that has one. */
  selected?: string;
  onSelect?: (id: string | undefined) => void;
};

/** A heading over one scrolling list of rows. */
export const ListPanel = ({ title, rows, empty, testId, selected, onSelect }: ListPanelProps) => (
  <Panel.Root>
    <Panel.Header>
      <Toolbar.Root>
        <Toolbar.Text>{rows.length > 0 ? `${title} (${rows.length})` : title}</Toolbar.Text>
      </Toolbar.Root>
    </Panel.Header>
    {rows.length === 0 ? (
      <Panel.Body>
        <Status.Empty icon={empty.icon} data-testid={testId}>
          {empty.label}
        </Status.Empty>
      </Panel.Body>
    ) : (
      <Panel.Body asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <Listbox.Root
              items={rows.map(({ id, label, description, icon }) => ({ value: id, label, description, icon }))}
              {...(onSelect ? { value: selected ?? '', onValueChange: onSelect } : {})}
              data-testid={testId}
            >
              <Listbox.Content aria-label={title}>
                {rows.map((row) => (
                  <Listbox.Item key={row.id} id={row.id} data-testid={`${testId}.item`}>
                    <Listbox.ItemIcon />
                    <Listbox.ItemText />
                    <Listbox.ItemDescription />
                  </Listbox.Item>
                ))}
              </Listbox.Content>
            </Listbox.Root>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Panel.Body>
    )}
  </Panel.Root>
);
