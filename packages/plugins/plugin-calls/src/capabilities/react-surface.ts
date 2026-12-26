//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { CallArticle, CallDebugPanel, CallSidebar, DisplayNameDialog, type DisplayNameDialogProps } from '#containers';
import { CallsCapabilities } from '#types';

import { DISPLAY_NAME_DIALOG } from '../constants.ts';

type CallRoomData = { subject: CallsCapabilities.Call; attendableId: string };

const isCallData = (data: unknown): data is CallRoomData => {
  const subject = (data as Record<string, unknown>)?.subject;
  return typeof subject === 'object' && typeof (subject as Record<string, unknown>)?.roomId === 'string';
};

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: 'activeCallCompanion',
        filter: Surface.makeFilter(AppSurface.deckCompanion('activeCall')),
        component: CallSidebar,
      }),
      Surface.create({
        id: 'devtoolsOverview',
        filter: Surface.makeFilter(AppSurface.DevtoolsOverview),
        component: CallDebugPanel,
      }),
      // TODO(wittjosiah): Update to use a typed token exported from plugin-calls.
      Surface.create({
        id: 'call',
        filter: Surface.makeFilter(AppSurface.Article, isCallData),
        component: CallArticle,
        props: ({ data: { subject, attendableId } }) => ({ roomId: subject.roomId, attendableId }),
      }),
      Surface.create({
        id: DISPLAY_NAME_DIALOG,
        filter: AppSurface.component<DisplayNameDialogProps>(AppSurface.Dialog, DISPLAY_NAME_DIALOG),
        component: DisplayNameDialog,
        props: ({ data: { props } }) => ({ ...props }),
      }),
    ]),
  ),
);
