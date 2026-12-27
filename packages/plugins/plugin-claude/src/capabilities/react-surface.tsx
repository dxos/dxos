//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as ConnectorSurface from '@dxos/plugin-connector/ConnectorSurface';

import { CLAUDE_CODE_CONNECTOR_ID } from '../constants.ts';
import { ClaudeCodeUsage } from '../containers/ClaudeCodeUsage/index.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      // The Claude Code token's own section on its connection page: the subscription's plan usage.
      Surface.create({
        id: 'claudeCodeUsage',
        filter: Surface.makeFilter(
          ConnectorSurface.ConnectionSection,
          ({ connection }) => connection.connectorId === CLAUDE_CODE_CONNECTOR_ID,
        ),
        component: ClaudeCodeUsage,
        props: ({ data: { connection } }) => ({ connection }),
      }),
    ]),
  ),
);
