//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

import * as Panel from '@dxos/react-ui/Panel';
import * as StoryEdge from '@dxos/storybook-testing/StoryEdge';

/** A story that runs on EDGE, under the toolbar that picks which EDGE (applied on reload) and shows the connection. */
export const EdgeFrame = ({ children }: PropsWithChildren) => (
  <Panel.Root>
    <Panel.Header>
      <StoryEdge.Toolbar />
    </Panel.Header>
    {/* `ModuleContainer.Root` pins itself to its nearest positioned ancestor, so the body is that ancestor. */}
    <Panel.Body classNames='relative'>{children}</Panel.Body>
  </Panel.Root>
);
