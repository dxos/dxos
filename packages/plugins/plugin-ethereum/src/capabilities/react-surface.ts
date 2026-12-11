//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';

import { AddAccountDialog, type AddAccountDialogProps } from '#containers';

import { ADD_ACCOUNT_DIALOG } from '../constants.ts';

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactSurface, [
      Surface.create({
        id: ADD_ACCOUNT_DIALOG,
        filter: AppSurface.component<AddAccountDialogProps>(AppSurface.Dialog, ADD_ACCOUNT_DIALOG),
        component: AddAccountDialog,
        props: ({ data: { props } }) => ({ ...props }),
      }),
    ]),
  ),
);
