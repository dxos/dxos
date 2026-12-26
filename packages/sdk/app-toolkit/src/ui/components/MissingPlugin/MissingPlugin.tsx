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
import { osTranslations } from '@dxos/ui-theme';

import { SettingsOperation } from '../../../operations/index.ts';
import { usePluginRegistryAvailable } from '../../hooks/index.ts';

export { getPluginKey } from './plugin-key.ts';

//
// Root
//

export type RootProps = PropsWithChildren<{
  /** Key of the plugin that is needed; see {@link getPluginKey}. */
  plugin?: string;
  /** Heads the notice when no plugin that is installed and off can be named. */
  title?: string;
}>;

/**
 * Says that a plugin is needed, with a button that enables it. When there is none to enable, the button searches the
 * plugin registry for it. The children replace the standard message.
 */
export const Root = ({ plugin: key, title, children }: RootProps) => {
  const { t } = UiHooks.useTranslation(osTranslations);
  const manager = PluginManagerProvider.usePluginManager();
  const enabled = useAtomValue(manager.enabled);
  const plugins = useAtomValue(manager.plugins);
  const failures = useAtomValue(manager.failed);
  const { invokePromise } = Hooks.useOperationInvoker();
  const registryAvailable = usePluginRegistryAvailable();
  const [state, setState] = useState<'idle' | 'pending' | 'failed'>('idle');

  const profile = plugins.find(({ meta }) => meta.profile.key === key)?.meta.profile;
  // Listed as enabled before it has started, so the notice stays as it is until then.
  const disabled = profile && (state === 'pending' || !enabled.includes(profile.key)) ? profile : undefined;
  const name = disabled && (disabled.name ?? disabled.key);

  const handleEnable = async (key: string) => {
    setState('pending');
    const succeeded = await manager.enable(key).pipe(
      Effect.catchCause((cause) => {
        log.warn('failed to enable plugin', { key, cause });
        return Effect.succeed(false);
      }),
      EffectEx.runPromise,
    );
    setState(succeeded ? 'idle' : 'failed');
  };

  // A plugin whose modules fail to start is turned off again after `enable` has succeeded.
  const failed =
    disabled && state !== 'pending' && (state === 'failed' || failures.some(({ id }) => id === disabled.key));
  return (
    <Banner.Root valence={failed ? 'error' : 'info'} icon='ph--puzzle-piece--regular' data-testid='missingPlugin'>
      <Banner.Title>
        {name ? t('missing-plugin.title', { plugin: name }) : (title ?? t('missing-plugin.unknown.title'))}
      </Banner.Title>
      <Banner.Body>
        {failed
          ? t('missing-plugin.failed.message', { plugin: name })
          : (children ?? (name ? t('missing-plugin.message', { plugin: name }) : t('missing-plugin.unknown.message')))}
      </Banner.Body>
      {disabled ? (
        <Button.Group>
          <Button.Root
            variant='primary'
            disabled={state === 'pending'}
            onClick={() => void handleEnable(disabled.key)}
            data-testid='missingPlugin.enable'
          >
            {t('missing-plugin.enable.label')}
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
        <Root {...props} />
      </Layout.Grid>
    </Panel.Body>
  </Panel.Root>
);

Article.displayName = 'MissingPlugin.Article';
