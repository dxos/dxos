//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as MeetingCapabilities from '@dxos/plugin-meeting/MeetingCapabilities';

import { MeetingWhiteboard } from '#containers';

import { CanvasNamespace } from '../namespace.ts';

/** A whiteboard tab in every meeting. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(MeetingCapabilities.Tab, {
      id: 'whiteboard',
      label: ['whiteboard.label', { ns: CanvasNamespace.key }],
      icon: 'ph--compass-tool--regular',
      match: Drawing.isDrawing,
      component: MeetingWhiteboard,
    }),
  ),
);
