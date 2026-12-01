//
// Copyright 2025 DXOS.org
//

import { useEffect } from 'react';

import { log } from '@dxos/log';
import { type Client, useClient } from '@dxos/react-client';
import { type ActionGraphProps, createMenuAction } from '@dxos/react-ui-menu';
import type * as Theme from '@dxos/react-ui/Theme';
import { messageValence } from '@dxos/ui-theme';

import { Script } from '#types';

import { deployScript, getFunctionUrl } from '../util/index.ts';

export type DeployActionProperties = { type: 'deploy' } | { type: 'copy' };

export type DeployState = {
  deploying: boolean;
  deployed: boolean;
  functionUrl: string;
  error: string;
};

import { ScriptNamespace } from '../namespace.ts';
import { type ScriptToolbarStateStore } from './useToolbarState.ts';

export type CreateDeployOptions = {
  state: ScriptToolbarStateStore;
  script: Script.Script;
  client: Client;
  t: Theme.TFunction;
};

export const createDeploy = ({ state, script, client, t }: CreateDeployOptions): ActionGraphProps => {
  const { value } = state;

  // TODO(wittjosiah): Should this be an action?
  const errorItem = createMenuAction('error', () => {}, {
    label: value.error ?? ['no-error.label', { ns: ScriptNamespace.key }],
    icon: 'ph--warning-circle--regular',
    hidden: !value.error,
    classNames: value.error && messageValence('error'),
  });

  const deployAction = createMenuAction<DeployActionProperties>(
    'deploy',
    async () => {
      if (!Script.getText(script)) {
        return;
      }

      state.set('error', undefined);
      state.set('deploying', true);

      const result = await deployScript({
        script,
        getEdgeHttpClient: () => client.edge.http,
        ownerDid: client.halo.identity.get()?.did,
      });

      if (result.success) {
        state.set('deployed', true);
        state.set('functionUrl', getFunctionUrl({ script, edgeUrl: getEdgeUrl(client) }));
      } else {
        log.catch(result.error);
        state.set('error', t('upload-failed.label'));
      }

      state.set('deploying', false);
    },
    {
      type: 'deploy',
      label: [value.deploying ? 'publishing.label' : 'deploy.label', { ns: ScriptNamespace.key }],
      icon: value.deploying ? 'ph--spinner-gap--regular' : 'ph--cloud-arrow-up--regular',
      disabled: value.deploying,
      classNames: value.deploying ? '[&_svg]:animate-spin' : '',
    },
  );

  const copyAction = createMenuAction<DeployActionProperties>(
    'copy',
    async () => {
      if (value.functionUrl) {
        await navigator.clipboard.writeText(value.functionUrl);
      }
    },
    {
      type: 'copy',
      label: ['copy-link.label', { ns: ScriptNamespace.key }],
      icon: 'ph--link--regular',
      disabled: !value.functionUrl,
    },
  );

  return {
    nodes: [errorItem, deployAction, copyAction],
    edges: [
      { source: 'root', target: 'error', relation: 'child' },
      { source: 'root', target: 'deploy', relation: 'child' },
      { source: 'root', target: 'copy', relation: 'child' },
    ],
  };
};

const getEdgeUrl = (client: Client): string => client.config.values.runtime?.services?.edge?.url ?? '';

export const useDeployState = ({ state, script }: { state: ScriptToolbarStateStore; script: Script.Script }) => {
  const { client, existingFunctionId } = useDeployDeps({ script });
  const edgeUrl = getEdgeUrl(client);
  const changed = script.body.changed;
  useEffect(() => {
    if (existingFunctionId) {
      state.set('functionUrl', getFunctionUrl({ script, edgeUrl }));
    }
  }, [existingFunctionId, script, edgeUrl, state]);

  useEffect(() => {
    state.set('deployed', Script.isDeployed(script));
  }, [changed, existingFunctionId, script, state]);
};

/** The script is its own deployed function, so its deployment is read off the script. */
export const useDeployDeps = ({ script }: { script: Script.Script }) => {
  const client = useClient();
  const existingFunctionId = Script.getFunctionId(script);
  return { client, existingFunctionId };
};
