//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { type DirectoryPicker, DirectoryPickerProvider } from '@dxos/react-ui-form';

import { NativeNamespace } from '../namespace.ts';

/** The desktop system's folder dialog, for every form's directory fields. */
const pickDirectory: DirectoryPicker = async (current) => {
  const { open } = await import('@tauri-apps/plugin-dialog');
  return (await open({ directory: true, multiple: false, defaultPath: current })) ?? undefined;
};

export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactContext, {
      id: NativeNamespace.key,
      context: ({ children }: PropsWithChildren) => (
        <DirectoryPickerProvider value={pickDirectory}>{children}</DirectoryPickerProvider>
      ),
    }),
  ),
);
