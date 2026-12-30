//
// Copyright 2026 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { useMemo } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as PluginManagerProvider from '@dxos/app-framework/PluginManagerProvider';
import { type OperationSignature, type TypeOperation, getTypeOperations } from '@dxos/react-ui-explorer';

/** What the operations the plugins contribute take and give, each with the name of its plugin. */
export const useOperationSignatures = (): OperationSignature[] => {
  const manager = PluginManagerProvider.usePluginManager();
  const handlers = useAtomValue(manager.capabilities.atomByModule(Capabilities.OperationHandler));
  const plugins = useAtomValue(manager.plugins);
  return useMemo(
    () =>
      Object.entries(handlers).flatMap(([moduleId, sets]) => {
        const profile = plugins.find((plugin) => plugin.modules.some((module) => module.id === moduleId))?.meta.profile;
        const plugin = profile?.name ?? profile?.key;
        return sets.flatMap((set) => set.definitions().map((definition) => ({ ...definition, plugin })));
      }),
    [handlers, plugins],
  );
};

/** The operations the plugins contribute that take or give the type, each with the name of its plugin. */
export const useTypeOperations = (typename: string | undefined): TypeOperation[] => {
  const signatures = useOperationSignatures();
  return useMemo(() => (typename ? getTypeOperations(typename, signatures) : []), [typename, signatures]);
};
