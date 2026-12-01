//
// Copyright 2023 DXOS.org
//

import { create } from '@bufbuild/protobuf';
import { type Context, createContext, useContext } from 'react';

import { LayoutRequestSchema } from '@dxos/protocols/buf/dxos/iframe_pb';
import { type LayoutRequest, ShellDisplay, ShellLayout, useClient } from '@dxos/react-client';

import { type MemoryShellRuntime } from './memory-shell-runtime.ts';

export type ShellContextProps = {
  runtime?: MemoryShellRuntime;
  setDisplay?: (display: ShellDisplay) => void;
};

export const ShellContext: Context<ShellContextProps> = createContext<ShellContextProps>({});

type SetLayout = (layout: ShellLayout, options?: Omit<LayoutRequest, 'layout'>) => void;

/**
 * @deprecated
 */
export const useShell = (): { setLayout: SetLayout } => {
  const client = useClient();
  const { runtime, setDisplay } = useContext(ShellContext);

  const setLayout: SetLayout = async (layout, options) => {
    if (runtime) {
      if (layout === ShellLayout.DEFAULT) {
        setDisplay?.(ShellDisplay.NONE);
      } else {
        setDisplay?.(ShellDisplay.FULLSCREEN);
      }

      runtime.setLayout(create(LayoutRequestSchema, { layout, ...options }));
    }

    await client.shell.open(layout, options);
  };

  return {
    setLayout,
  };
};
