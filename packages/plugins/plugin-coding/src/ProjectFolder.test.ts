//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import * as Project from '@dxos/compute/Project';

import * as ProjectFolder from './ProjectFolder.ts';
import * as Workspace from './Workspace.ts';

describe('ProjectFolder', () => {
  test("copies a project's old folder onto the project without overwriting one already set", ({ expect }) => {
    const moved = Project.make({ name: 'Moved' });
    const kept = Project.make({ name: 'Kept' });
    const blank = Project.make({ name: 'Blank' });
    Workspace.setHostPath(kept, 'laptop', '/current');
    Workspace.setHostPath(moved, 'desktop', '/desktop');

    const options = {
      device: 'laptop',
      state: { repositories: { [moved.id]: '  /Users/ada/code  ', [kept.id]: '/old', [blank.id]: '   ' } },
    };
    expect(ProjectFolder.copy(moved, options)).toBe(true);
    expect(Workspace.hostPath(Workspace.get(moved), 'laptop')).toBe('/Users/ada/code');
    expect(Workspace.hostPath(Workspace.get(moved), 'desktop')).toBe('/desktop');

    expect(ProjectFolder.copy(kept, options)).toBe(false);
    expect(Workspace.hostPath(Workspace.get(kept), 'laptop')).toBe('/current');

    expect(ProjectFolder.copy(blank, options)).toBe(false);
    expect(Workspace.get(blank)).toEqual([]);
  });
});
