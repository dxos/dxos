//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capability from '@dxos/app-framework/Capability';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';

import { MeetingWhiteboard } from '#containers';

import { TldrawNamespace } from '../namespace.ts';

/** Named by typename so this plugin need not depend on plugin-meeting, which already depends on it indirectly. */
const MEETING_TYPENAME = 'org.dxos.type.meeting';

/** A whiteboard tab in every meeting. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(AppCapabilities.ObjectTab, {
      host: MEETING_TYPENAME,
      id: 'whiteboard',
      label: ['whiteboard.label', { ns: TldrawNamespace.key }],
      icon: 'ph--compass-tool--regular',
      match: Drawing.isDrawing,
      component: MeetingWhiteboard,
    }),
  ),
);
