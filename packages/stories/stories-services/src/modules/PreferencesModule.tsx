//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { useCallback, useState } from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import * as Button from '@dxos/react-ui/Button';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { Preferences, Settings } from '../contracts/index.ts';
import { CallLog } from './CallLog.tsx';
import { bindingLabel, useServices, useSnapshot } from './ServicesContext.tsx';

type Reading = {
  readonly theme: string;
  /** How many times the rich service went to where the theme is kept. */
  readonly fetches: number;
};

/**
 * Story module: the consumer's view of `Preferences`, a rich service that is a plain tag. The
 * provider installed in the app decides how it is built: over the `Settings` contract, whose calls
 * the settings panel logs, or from the app's memory alone, with no call at all.
 */
export const PreferencesModule = () => {
  const { controller } = useServices();
  const snapshot = useSnapshot();
  const [reading, setReading] = useState<Reading>();
  const [error, setError] = useState<string>();
  const record = snapshot.self.services.find((service) => service.key === Preferences.Tag.key);
  const settingsCalls = snapshot.calls.filter((call) => call.key === Settings.Contract.key).length;

  const run = useCallback(
    (use: (preferences: Preferences.Api) => Effect.Effect<unknown, unknown>) => {
      setError(undefined);
      void EffectEx.runPromise(
        Effect.gen(function* () {
          // Resolved for each action, so the panel follows a provider that was replaced.
          const preferences = yield* controller.app.resolve(Preferences.Tag);
          yield* use(preferences);
          setReading({ theme: yield* preferences.theme, fetches: yield* preferences.fetches });
        }),
      ).catch((err) => {
        setReading(undefined);
        setError(err instanceof Error ? `${err.name}: ${err.message}` : String(err));
      });
    },
    [controller],
  );

  const handleRead = useCallback(() => run(() => Effect.void), [run]);
  const handleToggle = useCallback(
    () =>
      run((preferences) =>
        Effect.flatMap(preferences.theme, (theme) => preferences.setTheme(theme === 'dark' ? 'light' : 'dark')),
      ),
    [run],
  );

  return (
    <Panel.Root>
      <Panel.Header>
        <Toolbar.Root>
          <Toolbar.Text>Preferences</Toolbar.Text>
          <Button.Root icon='ph--eye--regular' label='Read' onClick={handleRead} data-testid='preferences-read' />
          <Button.Root
            icon='ph--swap--regular'
            label='Toggle theme'
            onClick={handleToggle}
            data-testid='preferences-toggle'
          />
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='flex flex-col gap-2 p-2'>
        <p className='text-sm text-fg-muted' data-testid='preferences-binding'>
          Preferences: {bindingLabel(snapshot.bindings[Preferences.Tag.key])}
        </p>
        <p className='text-sm text-fg-muted' data-testid='preferences-provider'>
          {record
            ? `Provider: ${record.provider}; requires ${record.requires.join(', ') || 'nothing'}`
            : 'A plain tag: install a preferences plugin in the app to provide it'}
        </p>
        {error && (
          <p className='text-sm text-error-text' data-testid='preferences-error'>
            {error}
          </p>
        )}
        {reading && (
          <p className='text-sm' data-testid='preferences-theme'>
            Theme: {reading.theme}; fetched {reading.fetches} times; {settingsCalls} calls of Settings so far
          </p>
        )}
        <CallLog contractKey={Preferences.Tag.key} />
      </Panel.Body>
    </Panel.Root>
  );
};
