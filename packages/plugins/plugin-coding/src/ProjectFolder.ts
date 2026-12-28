//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Project from '@dxos/compute/Project';

import type * as State from './types/State.ts';
import * as Workspace from './Workspace.ts';

/** Which device's folder is meant, and what that device keeps. */
export type Options = {
  /** The key of the device. */
  readonly device?: string;
  /** Folders chosen on the device before projects carried them. */
  readonly state?: State.State;
};

/**
 * The project's code folder on `device`. Folders chosen before projects carried them are in this device's own state,
 * and are read until the folder is next set.
 */
export const get = (project: Project.Project, { device, state }: Options): string | undefined =>
  Workspace.hostPath(Workspace.get(project), device) ?? (state?.repositories?.[project.id]?.trim() || undefined);

/**
 * Copies `project`'s folder from this device's old state (`State.repositories`) onto the project when it names none
 * for `device`; returns whether it did. The entry stays until the folder is next set, as the copy can still be lost:
 * to a crash before it is saved, or to another device writing the project's first folder at the same time.
 */
export const copy = (project: Project.Project, { device, state }: Options & { readonly device: string }): boolean => {
  const folder = state?.repositories?.[project.id]?.trim();
  if (!folder || Workspace.hostPath(Workspace.get(project), device) !== undefined) {
    return false;
  }
  Workspace.setHostPath(project, device, folder);
  return true;
};
