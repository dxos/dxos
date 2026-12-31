//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import { ServicePill } from '../parts.tsx';
import { type Workspace } from '../workspace.ts';
import { WorkspaceProvider } from '../WorkspaceContext.ts';
import { PAGE_LIMITS } from './page.ts';
import { type PeopleOfService } from './people.ts';
import { type Snapshot } from './snapshot.ts';

type TableProps = {
  title: string;
  note: string;
  columns: readonly { label: string; isText?: boolean }[];
  testId: string;
  children: ReactNode;
};

/** A count is read from its end, and a word from its start. */
const alignOf = (cell: ReactNode): string =>
  typeof cell === 'string' && cell !== '' ? 'text-start' : 'text-end tabular-nums';

/** A table whose first column is a service and whose others are counts. */
const Table = ({ title, note, columns, testId, children }: TableProps) => (
  <section className='flex flex-col gap-2 p-4'>
    <h2 className='text-sm font-medium'>{title}</h2>
    <p className='max-w-prose text-xs text-fg-subtle'>{note}</p>
    <table className='self-start text-xs' data-testid={testId}>
      <thead>
        <tr className='border-b border-separator text-fg-subtle'>
          <th className='py-1 pe-3 text-start font-normal'>Service</th>
          {columns.map(({ label, isText = false }) => (
            <th key={label} className={`px-3 py-1 font-normal ${isText ? 'text-start' : 'text-end'}`}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </section>
);

type RowProps = { service: string; cells: readonly ReactNode[] };

const Row = ({ service, cells }: RowProps) => (
  <tr className='border-b border-separator' data-service={service}>
    <td className='py-1 pe-3'>
      <ServicePill name={service} />
    </td>
    {cells.map((cell, index) => (
      <td key={index} className={`px-3 py-1 ${alignOf(cell)}`}>
        {cell}
      </td>
    ))}
  </tr>
);

export type PeopleTableProps = {
  workspace: Workspace;
  /** All that was taken, of which a page shows a part. */
  snapshot: Snapshot;
  people: readonly PeopleOfService[];
};

/** How far the services agree on who a person is, and which part of its rows each of them gave. */
export const PeopleTable = ({ workspace, snapshot, people }: PeopleTableProps) => (
  <WorkspaceProvider value={workspace}>
    <div className='dx-fill overflow-auto bg-base-surface'>
      <Table
        title='People'
        note='A person is matched where two services give the same address, account or link. Bots are left out.'
        columns={[
          { label: 'Persons' },
          { label: 'Matched' },
          { label: 'No match' },
          ...people.map(({ service }) => ({
            label: `With ${workspace.mounts.find(({ name }) => name === service)?.label ?? service}`,
          })),
        ]}
        testId='dxos.people'
      >
        {people.map(({ service, persons, matched, shared }) => (
          <Row
            key={service}
            service={service}
            cells={[
              persons,
              matched,
              persons - matched,
              ...people.map((other) => (other.service === service ? '' : shared[other.service])),
            ]}
          />
        ))}
      </Table>
      <Table
        title='Rows'
        note='The snapshot holds a window of each table, and the explorer makes objects of a part of that.'
        columns={[
          { label: 'Table', isText: true },
          { label: 'In the explorer' },
          { label: 'In the snapshot' },
          { label: 'Limit' },
          { label: 'In the service' },
          { label: 'Window', isText: true },
        ]}
        testId='dxos.windows'
      >
        {workspace.mounts.flatMap(({ name, source }) =>
          Object.entries(snapshot.windows[source] ?? {}).map(([table, { limit, total, of }]) => {
            const rows = snapshot.mounts[source]?.[table]?.length ?? 0;
            return (
              <Row
                key={`${name} ${table}`}
                service={name}
                cells={[
                  table,
                  Math.min(rows, PAGE_LIMITS[source]?.[table]?.limit ?? rows),
                  rows,
                  limit,
                  total ?? 'not said',
                  of ?? 'all',
                ]}
              />
            );
          }),
        )}
      </Table>
    </div>
  </WorkspaceProvider>
);
