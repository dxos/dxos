//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import {
  AddMcpConnection,
  AskToEnablePlugin,
  EnableSkills,
  QueryMcpConnections,
  QueryOperations,
  QuerySkills,
  QueryTypes,
  ReadSkill,
  Search,
  SetMcpConnection,
} from './definitions.ts';

export * as SkillManagerOperations from './definitions.ts';

export const SkillManagerHandlers = OperationHandlerSet.lazy([
  QuerySkills.pipe(Operation.lazyHandler(() => import('./query-skills.ts'))),
  QueryOperations.pipe(Operation.lazyHandler(() => import('./query-operations.ts'))),
  QueryTypes.pipe(Operation.lazyHandler(() => import('./query-types.ts'))),
  EnableSkills.pipe(Operation.lazyHandler(() => import('./enable-skills.ts'))),
  AddMcpConnection.pipe(Operation.lazyHandler(() => import('./add-mcp-connection.ts'))),
  QueryMcpConnections.pipe(Operation.lazyHandler(() => import('./query-mcp-connections.ts'))),
  SetMcpConnection.pipe(Operation.lazyHandler(() => import('./set-mcp-connection.ts'))),
  Search.pipe(Operation.lazyHandler(() => import('./search.ts'))),
  ReadSkill.pipe(Operation.lazyHandler(() => import('./read-skill.ts'))),
  AskToEnablePlugin.pipe(Operation.lazyHandler(() => import('./ask-to-enable-plugin.ts'))),
]);
