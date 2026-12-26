//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Effect from 'effect/Effect';
import React, { type PropsWithChildren, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import * as EffectEx from '@dxos/effect/EffectEx';
import { log } from '@dxos/log';
import * as Banner from '@dxos/react-ui/Banner';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Panel from '@dxos/react-ui/Panel';
import type * as Util from '@dxos/react-ui/Util';
import { osTranslations } from '@dxos/ui-theme';

import { SettingsOperation } from '../../../operations/index.ts';
import { usePluginRegistryAvailable } from '../../hooks/index.ts';

export { getPluginKey } from './plugin-key.ts';

//
// Root
//

export type RootProps = Util.ThemedClassName<
  PropsWithChildren<{
    /** Key of the plugin that is needed; see {@link getPluginKey}. */
    plugin?: string;
    /** Heads the notice when no plugin that is installed and off can be named. */
    title?: string;
  }>
>;

/**
 * Says that a plugin is needed, with a button that enables it, or tries again when it failed to start. When there is
 * none to enable, the button searches the plugin registry for it. The children replace the standard message.
 */
export const Root = ({ classNames, plugin: key, title, children }: RootProps) => {
  const { t } = UiHooks.useTranslation(osTranslations);
  const manager = PluginManagerProvider.usePluginManager();
  const enabled = useAtomValue(manager.enabled);
  const plugins = useAtomValue(manager.plugins);
  const failures = useAtomValue(manager.failed);
  const { invokePromise } = Hooks.useOperationInvoker();
  const registryAvailable = usePluginRegistryAvailable();
  const [state, setState] = useState<'idle' | 'pending' | 'failed'>('idle');

  const profile = plugins.find(({ meta }) => meta.profile.key === key)?.meta.profile;
  const failure = failures.find(({ id }) => id === key);
  // Listed as enabled before it has started, and still so after some failures.
  const stopped = profile && (state === 'pending' || failure || !enabled.includes(profile.key)) ? profile : undefined;
  const failed = stopped && state !== 'pending' && (failure || state === 'failed');
  const name = stopped && (stopped.name ?? stopped.key);

  const handleEnable = async (key: string) => {
    setState('pending');
    // Enabling a plugin that is on does not run a module that failed again, so it is turned off first.
    const restart = failure?.phase === 'activation' && enabled.includes(key);
    const ready = restart ? manager.disable(key, { cascade: false }) : Effect.succeed(true);
    const succeeded = await ready.pipe(
      Effect.flatMap((ready) => (ready ? manager.enable(key) : Effect.succeed(false))),
      Effect.catchCause((cause) => {
        log.warn('failed to enable plugin', { key, cause });
        return Effect.succeed(false);
      }),
      EffectEx.runPromise,
    );
    setState(succeeded ? 'idle' : 'failed');
  };

  return (
    <Banner.Root
      classNames={classNames}
      valence={failed ? 'error' : 'info'}
      icon={failed ? undefined : 'ph--puzzle-piece--regular'}
      data-testid='missingPlugin'
    >
      <Banner.Title>
        {name
          ? t(failed ? 'missing-plugin.failed.title' : 'missing-plugin.title', { plugin: name })
          : (title ?? t('missing-plugin.unknown.title'))}
      </Banner.Title>
      <Banner.Body>
        {failed
          ? t('missing-plugin.failed.message')
          : (children ?? t(name ? 'missing-plugin.message' : 'missing-plugin.unknown.message'))}
      </Banner.Body>
      {stopped ? (
        <Button.Group>
          <Button.Root
            variant='primary'
            disabled={state === 'pending'}
            onClick={() => void handleEnable(stopped.key)}
            data-testid='missingPlugin.enable'
          >
            {t(failed ? 'missing-plugin.retry.label' : 'missing-plugin.enable.label')}
          </Button.Root>
        </Button.Group>
      ) : (
        registryAvailable && (
          <Button.Group>
            <Button.Root
              variant='primary'
              onClick={() =>
                void invokePromise(SettingsOperation.OpenPluginRegistry, key ? { filter: key.split('.').at(-1) } : {})
              }
              data-testid='missingPlugin.find'
            >
              {t('missing-plugin.find.label')}
            </Button.Root>
          </Button.Group>
        )
      )}
    </Banner.Root>
  );
};

Root.displayName = 'MissingPlugin.Root';

//
// Article
//

export type ArticleProps = RootProps & {
  /** The surface's own role. */
  role?: string;
};

/** The notice in place of an article that the plugin would draw. */
export const Article = ({ role, ...props }: ArticleProps) => (
  <Panel.Root role={role}>
    <Panel.Body asChild>
      <Layout.Grid center classNames='p-8'>
        <Root {...props} classNames={['min-w-[min(100%,var(--spacing-message-min-width))]', props.classNames]} />
      </Layout.Grid>
    </Panel.Body>
  </Panel.Root>
);

Article.displayName = 'MissingPlugin.Article';
