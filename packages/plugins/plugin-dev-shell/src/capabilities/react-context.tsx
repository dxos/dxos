//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { DirectoryPickerProvider } from '@dxos/react-ui-form';

import { pickDirectory } from '#shell';

import { DevShellNamespace } from '../namespace.ts';

/** A browser cannot tell a page a folder's path, so forms ask the dev server, which is on the same machine. */
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactContext, {
      id: DevShellNamespace.key,
      context: ({ children }: PropsWithChildren) => (
        <DirectoryPickerProvider value={pickDirectory}>{children}</DirectoryPickerProvider>
      ),
    }),
  ),
);
