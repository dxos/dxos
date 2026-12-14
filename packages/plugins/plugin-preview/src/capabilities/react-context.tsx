//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as Hooks from '@dxos/app-toolkit/Hooks';
import { type RefNavigation, RefNavigationProvider } from '@dxos/react-ui-form';

import { PreviewNamespace } from '../namespace.ts';

const navigation: RefNavigation = { canNavigate: Hooks.canNavigateToSubject };

// Contributed by the plugin that handles `DxAnchorActivate` navigation, so a form offers to open only what it opens.
export default Capability.makeModule(() =>
  Effect.succeed(
    Capability.contribute(Capabilities.ReactContext, {
      id: PreviewNamespace.key,
      context: ({ children }: PropsWithChildren) => (
        <RefNavigationProvider value={navigation}>{children}</RefNavigationProvider>
      ),
    }),
  ),
);
