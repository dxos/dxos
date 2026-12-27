//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as Status from '@dxos/react-ui/Status';
import * as Toolbar from '@dxos/react-ui/Toolbar';

export type PlaceholderProps = {
  title: string;
  message: string;
  testId: string;
};

/** A cell whose object does not exist yet, saying what makes it appear. */
export const Placeholder = ({ title, message, testId }: PlaceholderProps) => (
  <Panel.Root data-testid={testId}>
    <Panel.Header>
      <Toolbar.Root>
        <Toolbar.Text>{title}</Toolbar.Text>
      </Toolbar.Root>
    </Panel.Header>
    <Panel.Body>
      <Status.Empty>{message}</Status.Empty>
    </Panel.Body>
  </Panel.Root>
);
