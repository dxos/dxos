//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Flex } from '@dxos/react-ui/Layout';

import { shortTypename } from '../../util/index.ts';
import { ROW_HEIGHT } from './schema-layout.ts';
import { type SchemaField } from './schema-model.ts';

export type FieldRowProps = SchemaField & {
  /** Makes the type a ref points at a button, where there is somewhere to go to. */
  onTargetClick?: () => void;
};

/** A field of a type: its name, and what it holds. */
export const FieldRow = ({ name, kind, many, keyed, target, onTargetClick }: FieldRowProps) => {
  const type = (
    <>
      {target ? shortTypename(target) : kind}
      {many && (keyed ? '{}' : '[]')}
    </>
  );
  return (
    <Flex asChild gap='sm' align='center' justify='between' classNames='px-2 text-xs' style={{ height: ROW_HEIGHT }}>
      <li data-testid='schema-browser.field'>
        <span className='truncate'>{name}</span>
        {onTargetClick ? (
          <button
            type='button'
            className='dx-focus-ring shrink-0 text-description underline'
            data-testid='schema-browser.field-target'
            onClick={onTargetClick}
          >
            {type}
          </button>
        ) : (
          <span className='shrink-0 text-description'>{type}</span>
        )}
      </li>
    </Flex>
  );
};
