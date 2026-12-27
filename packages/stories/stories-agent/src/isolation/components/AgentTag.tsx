//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Tag from '@dxos/react-ui/Tag';
import { Task } from '@dxos/types';

/** Names the agent that holds a task; on the task only, since its steps have the same agent. */
export const agentTag = (task: Task.Task) =>
  task.delegate?.name && Task.getParentTask(task) === undefined ? (
    <Tag.Tag hue='neutral' variant='outline'>
      {task.delegate.name}
    </Tag.Tag>
  ) : null;
