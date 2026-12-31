//
// Copyright 2026 DXOS.org
//

import { FILES, type GroupMembers, type PersonLinks, type Snapshot, type WorkspaceFiles } from './snapshot.ts';

/** The root of the package from this file. */
const PACKAGE = '../../../../../';

/**
 * Reads a file of the workspace from the server that serves this module; nothing where it is not there. The address is
 * put together when the page runs, so that no bundler finds the file and takes it into a build.
 */
const read = async <T>(name: string): Promise<T | undefined> => {
  const here = import.meta.url;
  const response = await fetch(new URL(`${PACKAGE}${FILES.directory}/${name}`, here));
  // A server that has no such file may answer with its page.
  const isJson = response.headers.get('content-type')?.includes('json');
  return response.ok && isJson ? response.json() : undefined;
};

/** The workspace files the fetch script wrote; nothing where it was not run. */
export const loadFiles = async (): Promise<WorkspaceFiles | undefined> => {
  const [snapshot, links, members] = await Promise.all([
    read<Snapshot>(FILES.snapshot),
    read<PersonLinks>(FILES.links),
    read<GroupMembers>(FILES.members),
  ]);
  return (
    snapshot && {
      snapshot,
      links: links ?? { links: [] },
      members: members ?? { groups: { 'core-team': [], 'hub-admins': [], 'community': [] } },
    }
  );
};
