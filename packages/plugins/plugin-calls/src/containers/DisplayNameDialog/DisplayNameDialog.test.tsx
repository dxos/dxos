//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as ManagedRuntime from 'effect/ManagedRuntime';
import * as Option from 'effect/Option';
import * as Stream from 'effect/Stream';
import React, { Suspense } from 'react';
import { afterEach, describe, expect, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { setupPluginManager } from '@dxos/app-framework/testing';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { Identity, IdentityError, Space } from '@dxos/halo';
import { HaloProvider } from '@dxos/halo-react';
import { IdentityDid } from '@dxos/keys';
import { OperationInvoker } from '@dxos/operation';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import * as Dialog from '@dxos/react-ui/Dialog';

import { DISPLAY_NAME_DIALOG } from '../../constants.ts';
import { DisplayNameDialog } from './DisplayNameDialog.tsx';

const PROFILE_DATA = { emoji: '🦊', hue: 'orange' };
const CLOSE = { subject: DISPLAY_NAME_DIALOG, state: false };

describe('DisplayNameDialog', () => {
  afterEach(cleanup);

  // Closed first, so that nobody can cancel a call that is then joined.
  test('closes, saves the name with the rest of the profile, then goes on', async () => {
    const steps = renderDialog();
    await submit('Dana ');
    await waitFor(() => expect(steps).toHaveLength(3));
    expect(steps).toEqual([CLOSE, { displayName: 'Dana', data: PROFILE_DATA }, 'go on']);
  });

  test('shows a failed save and goes no further', async () => {
    const steps = renderDialog({ error: new IdentityError({ message: 'cannot save' }) });
    await submit('Dana');
    await waitFor(() => expect(steps).toContain('toast'));
    // Whatever follows the toast has run by the next task.
    await new Promise((resolve) => setTimeout(resolve));
    expect(steps).toEqual([CLOSE, { displayName: 'Dana', data: PROFILE_DATA }, 'toast']);
  });
});

const submit = async (name: string) => {
  fireEvent.change(await screen.findByRole('textbox', undefined, { timeout: 4_000 }), { target: { value: name } });
  fireEvent.click(screen.getByTestId('save-button'));
};

/** The dialog over an identity with no name, whose save fails with `error` if set; returns what it does, in order. */
const renderDialog = ({ error }: { error?: IdentityError } = {}) => {
  const steps: unknown[] = [];
  const identity = Option.some<Identity.Info>({ did: IdentityDid.random(), data: PROFILE_DATA });
  const manager = setupPluginManager();
  const runtime = ManagedRuntime.make(
    Layer.mergeAll(
      Layer.succeed(Capability.Service, manager.capabilities),
      Layer.mock(Identity.Service, {
        identity: Stream.make(identity),
        getSnapshot: () => identity,
        subscribe: () => () => {},
        getDevicesSnapshot: () => [],
        getEdgeIdentity: () => Option.none(),
      }),
      Layer.mock(Space.Service, {}),
    ),
  );
  const handlers = [
    LayoutOperation.UpdateDialog.pipe(
      Operation.withHandler((input) => Effect.sync(() => void steps.push(input))),
      Operation.opaqueHandler,
    ),
    LayoutOperation.AddToast.pipe(
      Operation.withHandler(() => Effect.sync(() => void steps.push('toast'))),
      Operation.opaqueHandler,
    ),
    ClientOperation.UpdateProfile.pipe(
      Operation.withHandler((profile) =>
        Effect.sync(() => void steps.push(profile)).pipe(Effect.andThen(error ? Effect.fail(error) : Effect.void)),
      ),
      Operation.opaqueHandler,
    ),
  ];
  const invoker = OperationInvoker.make(() => Effect.succeed(handlers), runtime);
  manager.capabilities.contribute({
    module: 'test',
    interface: Capabilities.OperationInvoker,
    implementation: invoker,
  });

  render(
    <RegistryContext.Provider value={manager.registry}>
      <PluginManagerProvider.Root value={manager}>
        <HaloProvider services={runtime.runSync(Effect.context<Identity.Service | Space.Service>())}>
          <Dialog.Root open>
            <Suspense>
              <DisplayNameDialog onSaved={async () => void steps.push('go on')} />
            </Suspense>
          </Dialog.Root>
        </HaloProvider>
      </PluginManagerProvider.Root>
    </RegistryContext.Provider>,
  );
  return steps;
};
