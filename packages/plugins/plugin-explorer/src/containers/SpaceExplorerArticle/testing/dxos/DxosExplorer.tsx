//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as EffectEx from '@dxos/effect/EffectEx';
import * as Icon from '@dxos/react-ui/Icon';
import { Loading } from '@dxos/react-ui/testing';

import { type AccessModel } from '../access.ts';
import { useLoaded } from '../useReaderSpace.ts';
import { WorkspaceExplorer, type WorkspaceExplorerProps } from '../WorkspaceExplorer.tsx';
import { makeDxos } from './dxos.ts';
import { GROUPS } from './halo.ts';
import { loadFiles } from './load.ts';
import { pageOf } from './page.ts';
import { type PeopleOfService, peopleOf } from './people.ts';
import { PeopleTable } from './PeopleTable.tsx';
import { SAMPLE } from './sample.ts';
import { FETCH_COMMAND, FILES, type GroupId, type Snapshot, type WorkspaceFiles } from './snapshot.ts';

/** Where the rows are from: the files of the fetch script, the invented sample, or no files at all. */
export type WorkspaceSource = 'files' | 'sample' | 'none';

type Loaded = { model: AccessModel; snapshot: Snapshot; people: readonly PeopleOfService[] };

const load = async (files: WorkspaceFiles): Promise<Loaded> => {
  const model = await EffectEx.runPromise(makeDxos({ ...files, snapshot: pageOf(files) }));
  // People are counted over all that was taken, not over what a page holds of it.
  const { workspace } = await EffectEx.runPromise(makeDxos(files));
  return { model, snapshot: files.snapshot, people: peopleOf(workspace, files.snapshot) };
};

/** Each source has one load, which is made once however many pages ask for it. */
const once = <T,>(make: () => Promise<T>) => {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
};

const LOADS: Readonly<Record<WorkspaceSource, () => Promise<Loaded | 'none'>>> = {
  files: once(async () => {
    const files = await loadFiles();
    return files ? load(files) : 'none';
  }),
  sample: once(() => load(SAMPLE)),
  none: once(async (): Promise<'none'> => 'none'),
};

/** Says how to get the rows, where there are none. */
export const NoSnapshot = () => (
  <div className='dx-fill flex flex-col items-center justify-center gap-3 p-4 text-sm' data-testid='dxos.no-snapshot'>
    <Icon.Icon icon='ph--database--regular' size='lg' classNames='text-fg-subtle' />
    <p>There is no snapshot of the DXOS workspace on this computer. This command makes one:</p>
    <code className='rounded-md border border-separator bg-card-surface px-3 py-2 font-mono'>{FETCH_COMMAND}</code>
    <p className='max-w-prose text-center text-xs text-fg-subtle'>
      It reads the services with the tokens in <code>.secrets</code> and writes files that git ignores.
    </p>
  </div>
);

/** Says that a group has nobody to look as. */
const NoMember = ({ group }: { group: GroupId }) => (
  <div className='dx-fill flex items-center justify-center p-4 text-sm' data-testid='dxos.no-member'>
    <p>
      Nobody is in the group {GROUPS[group].name}. Add a key of a person to{' '}
      <code>{`${FILES.directory}/${FILES.members}`}</code>.
    </p>
  </div>
);

export type DxosExplorerProps = Omit<WorkspaceExplorerProps, 'model' | 'actor'> & {
  source?: WorkspaceSource;
  /** The group whose first member looks; everything where unset, since the code names no person. */
  as?: GroupId;
  /** Shows how far the services agree on who a person is, in place of the explorer. */
  people?: boolean;
};

/** The DXOS workspace, from a snapshot of its services. */
export const DxosExplorer = ({ source = 'files', as, people = false, ...props }: DxosExplorerProps) => {
  const loaded = useLoaded(LOADS[source]);
  if (!loaded) {
    return <Loading data={{ snapshot: 'loading' }} />;
  }
  if (loaded === 'none') {
    return <NoSnapshot />;
  }
  const { model, snapshot } = loaded;
  if (people) {
    return <PeopleTable workspace={model.workspace} snapshot={snapshot} people={loaded.people} />;
  }
  const actor = as && model.workspace.findGroup(as)?.members[0];
  // With no actor the explorer withholds nothing, which is not what a member of the group reads.
  if (as && !actor) {
    return <NoMember group={as} />;
  }
  return <WorkspaceExplorer {...props} model={model} actor={actor} />;
};
