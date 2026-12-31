//
// Copyright 2026 DXOS.org
//

import React, { Fragment, type ReactNode } from 'react';

import * as HoverCard from '@dxos/react-ui/HoverCard';
import * as Icon from '@dxos/react-ui/Icon';

import { type OperationDescription, describeField, describeOutput, describeSignature } from '../SchemaDiagram/index.ts';

const DEFAULT_ICON = 'ph--function--regular';

export type OperationRowProps = {
  operation: OperationDescription;
  /** The argument an object already fills, and what that object is called. */
  filled?: { argument: string; title: string };
  /** What opens on hover or focus of the name; a list that shows the chosen operation beside it needs none. */
  card?: ReactNode;
};

/** An operation as a line: its name whole, then what it takes and gives in what room is left. */
export const OperationRow = ({ operation, filled, card }: OperationRowProps) => {
  const signature = describeSignature(operation);
  const name = (
    <>
      <Icon.Icon icon={operation.icon ?? DEFAULT_ICON} size='xs' classNames='shrink-0 text-fg-subtle' />
      <span>{operation.name}</span>
    </>
  );
  const layout = 'flex shrink-0 items-center gap-1 whitespace-nowrap text-start';
  return (
    <span className='flex min-w-0 items-center gap-1 font-mono text-xs' data-testid='operation-row'>
      {card ? (
        <HoverCard.Root positioning={{ placement: 'bottom-start' }}>
          <HoverCard.Trigger asChild>
            <button className={layout} data-testid='operation-row.name'>
              {name}
            </button>
          </HoverCard.Trigger>
          <HoverCard.Content arrow={false} classNames='w-96 p-0'>
            {card}
          </HoverCard.Content>
        </HoverCard.Root>
      ) : (
        <span className={layout} data-testid='operation-row.name'>
          {name}
        </span>
      )}
      <span className='min-w-0 truncate text-fg-subtle' title={signature} data-testid='operation-row.signature'>
        (
        {operation.inputs.map((field, index) => (
          <Fragment key={field.name}>
            {index > 0 && ', '}
            {field.name === filled?.argument ? (
              <span className='text-fg-muted' data-filled={field.name}>
                {field.name}: {filled.title}
              </span>
            ) : (
              describeField(field)
            )}
          </Fragment>
        ))}
        ) → {describeOutput(operation)}
      </span>
    </span>
  );
};

OperationRow.displayName = 'OperationRow';
