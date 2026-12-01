//
// Copyright 2024 DXOS.org
//

import React, { useCallback, useRef } from 'react';

import * as Operation from '@dxos/compute/Operation';
import { Filter, Ref } from '@dxos/echo';
import { parseId } from '@dxos/keys';
import { useClient } from '@dxos/react-client';

import { useComputeNodeState } from '../hooks/index.ts';
import { Box, type ComputeNodeViewProps, TextBox, type TextBoxControl, type TextBoxProps } from './common/index.ts';
import { type FunctionShape } from './function-def.ts';

//
// Component
//

type FunctionShapeComponentProps = ComputeNodeViewProps<FunctionShape> & Pick<TextBoxProps, 'placeholder'>;

export const FunctionShapeComponent = ({ node: shape, placeholder }: FunctionShapeComponentProps) => {
  const client = useClient();
  const { node, runtime } = useComputeNodeState(shape);
  const inputRef = useRef<TextBoxControl>(null);

  const handleEnter = useCallback(
    async (text: string) => {
      const value = text.trim();
      const { spaceId, objectId } = parseId(value);
      if (!spaceId || !objectId) {
        return;
      }

      const space = client.spaces.get(spaceId);
      const object = space?.db.query(Filter.id(objectId)).runSync()[0];
      // A pasted id names an operation definition, a script's included.
      if (!space || !Operation.isDefinition(object)) {
        return;
      }
      const fn = object;

      node.value = value;
      node.function = Ref.make(fn);
      node.inputSchema = fn.inputSchema;
      node.outputSchema = fn.outputSchema;
    },
    [client, node],
  );

  const handleAction = useCallback(
    (action: 'run' | 'open' | 'close') => {
      if (action !== 'run') {
        return;
      }

      runtime.evalNode();
    },
    [runtime],
  );

  return (
    <Box shape={shape} title='Function' onAction={handleAction}>
      <TextBox
        placeholder={placeholder}
        ref={inputRef}
        value={node.value}
        language={node.valueType === 'object' ? 'json' : undefined}
        onBlur={handleEnter}
        onEnter={handleEnter}
      />
    </Box>
  );
};
