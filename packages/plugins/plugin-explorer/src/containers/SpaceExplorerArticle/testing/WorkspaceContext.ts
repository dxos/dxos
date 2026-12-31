//
// Copyright 2026 DXOS.org
//

import { createContext, useContext } from 'react';

import { invariant } from '@dxos/invariant';

import { type Workspace } from './workspace.ts';

const WorkspaceContext = createContext<Workspace | undefined>(undefined);

/** Gives the workspace to the pills, rows and cards, which are shown too far down to be handed it. */
export const WorkspaceProvider = WorkspaceContext.Provider;

export const useWorkspace = (): Workspace => {
  const workspace = useContext(WorkspaceContext);
  invariant(workspace, 'no workspace');
  return workspace;
};
