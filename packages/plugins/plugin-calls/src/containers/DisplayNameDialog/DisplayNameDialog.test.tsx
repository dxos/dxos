//
// Copyright 2026 DXOS.org
//
// @vitest-environment happy-dom

import { RegistryContext } from '@effect/atom-react/RegistryContext';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import * as Context from 'effect/Context';
import * as Option from 'effect/Option';
import * as Stream from 'effect/Stream';
import React, { Suspense } from 'react';
import { afterEach, describe, expect, test } from 'vitest';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { setupPluginManager } from '@dxos/app-framework/testing';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Identity, type Space } from '@dxos/halo';
import { HaloProvider } from '@dxos/halo-react';
import * as ClientOperation from '@dxos/plugin-client/ClientOperation';
import * as Dialog from '@dxos/react-ui/Dialog';

import { DisplayNameDialog } from './DisplayNameDialog.tsx';

const PROFILE_DATA = { emoji: '🦊', hue: 'orange' };

describe('DisplayNameDialog', () => {
  afterEach(cleanup);

  // Closed first, so that nobody can cancel a call that is then joined.
  test('closes, saves the name with the rest of the profile, then goes on', async () => {
    const steps = renderDialog();
    await submit('Dana ');
    await waitFor(() => expect(steps).toHaveLength(3));
    expect(steps).toEqual(['close', { displayName: 'Dana', data: PROFILE_DATA }, 'go on']);
  });

  test('shows a failed save and goes no further', async () => {
    const steps = renderDialog({ error: new Error('cannot save') });
    await submit('Dana');
    await waitFor(() => expect(steps).toContain('toast'));
    // Whatever follows the toast has run by the next task.
    await new Promise((resolve) => setTimeout(resolve));
    expect(steps).toEqual(['close', { displayName: 'Dana', data: PROFILE_DATA }, 'toast']);
  });
});

const submit = async (name: string) => {
  fireEvent.change(await screen.findByRole('textbox', undefined, { timeout: 4_000 }), { target: { value: name } });
  fireEvent.click(screen.getByTestId('save-button'));
};

/** The dialog over an identity with no name, whose save has `result`; returns what it does, in order. */
const renderDialog = (result: { error?: Error } = {}) => {
  const steps: unknown[] = [];
  const invokePromise = async (operation: unknown, input: unknown) => {
    if (operation === ClientOperation.UpdateProfile) {
      steps.push(input);
      return result;
    }
    steps.push(operation === LayoutOperation.AddToast ? 'toast' : 'close');
    return {};
  };
  const manager = setupPluginManager({
    capabilities: [
      Capability.contribute(Capabilities.OperationInvoker, {
        invokePromise,
      } as unknown as Capabilities.OperationInvoker),
    ],
  });
  const identity = Option.some({ data: PROFILE_DATA } as unknown as Identity.Info);
  const services = Context.make(Identity.Service, {
    identity: Stream.make(identity),
    getSnapshot: () => identity,
  } as unknown as Identity.ServiceApi) as Context.Context<Identity.Service | Space.Service>;

  render(
    <RegistryContext.Provider value={manager.registry}>
      <PluginManagerProvider.Root value={manager}>
        <HaloProvider services={services}>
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
