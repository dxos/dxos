//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import * as UiHooks from '@dxos/react-ui/Hooks';
import { mx } from '@dxos/ui-theme';

import { AssistantNamespace } from '../../namespace.ts';

/** One named value; a row with no value is left out. */
export type Fact = {
  /** What the value is. */
  readonly label: string;
  /** The value; unset or empty hides the row. */
  readonly value: ReactNode;
};

/** Props of {@link Facts}. */
export type FactsProps = {
  /** The values, in the order shown. */
  facts: readonly Fact[];
  /** Test id of the table. */
  testId?: string;
};

/** Named values, one per line, leaving out those that are not set. */
export const Facts = ({ facts, testId }: FactsProps) => (
  <table className='w-full text-xs border-collapse' data-testid={testId}>
    <tbody>
      {facts
        .filter(({ value }) => value !== undefined && value !== null && value !== '')
        .map(({ label, value }) => (
          <tr key={label} className='align-top'>
            <th scope='row' className='w-40 px-2 py-1 text-start font-normal text-fg-muted'>
              {label}
            </th>
            <td className='px-2 py-1 font-mono break-all'>{value}</td>
          </tr>
        ))}
    </tbody>
  </table>
);

Facts.displayName = 'Facts';

/** Props of {@link DataTable}. */
export type DataTableProps = {
  /** Column headings; `numeric` ones align their cells to the right. */
  columns: readonly { readonly label: string; readonly numeric?: boolean }[];
  /** One row per item; `cells` line up with `columns`. */
  rows: readonly { readonly id: string; readonly cells: readonly ReactNode[] }[];
  /** A last row that sums up the others. */
  footer?: readonly ReactNode[];
  /** Test id of the table, or of the line shown in its place. */
  testId?: string;
};

/** A small table, or a line that says there is nothing to list. */
export const DataTable = ({ columns, rows, footer, testId }: DataTableProps) => {
  const { t } = UiHooks.useTranslation(AssistantNamespace.key);
  if (rows.length === 0) {
    return (
      <p className='px-2 py-1 text-xs text-fg-subtle' data-testid={testId}>
        {t('inspector.none.message')}
      </p>
    );
  }

  const cellClass = (index: number) =>
    mx('px-2 py-1', columns[index]?.numeric ? 'text-end tabular-nums' : 'text-start break-all');
  return (
    <table className='w-full text-xs border-collapse' data-testid={testId}>
      <thead>
        <tr className='border-b border-separator text-fg-muted'>
          {columns.map(({ label }, index) => (
            <th key={label} scope='col' className={mx(cellClass(index), 'font-normal')}>
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map(({ id, cells }) => (
          <tr key={id} className='align-top font-mono'>
            {cells.map((cell, index) => (
              <td key={index} className={cellClass(index)}>
                {cell}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
      {footer && (
        <tfoot>
          <tr className='border-t border-separator font-mono'>
            {footer.map((cell, index) => (
              <td key={index} className={cellClass(index)}>
                {cell}
              </td>
            ))}
          </tr>
        </tfoot>
      )}
    </table>
  );
};

DataTable.displayName = 'DataTable';
