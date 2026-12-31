//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Loading } from '@dxos/react-ui/testing';

import { useLoaded } from '../useReaderSpace.ts';
import { WorkspaceExplorer, type WorkspaceExplorerProps } from '../WorkspaceExplorer.tsx';
import { loadAccess } from './company.ts';

export type CompanyExplorerProps = Omit<WorkspaceExplorerProps, 'model'>;

/** Alien Labs in the explorer. */
export const CompanyExplorer = (props: CompanyExplorerProps) => {
  const model = useLoaded(loadAccess);
  return model ? <WorkspaceExplorer {...props} model={model} /> : <Loading data={{ access: 'loading' }} />;
};
