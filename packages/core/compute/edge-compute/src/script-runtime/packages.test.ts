//
// Copyright 2026 DXOS.org
//

import { describe, test } from 'vitest';

import { getMissingScriptRuntimeDependencies, getScriptRuntimePackageNames } from './packages.ts';

describe('script runtime packages', () => {
  test('a subpath specifier resolves from its package, counted once', ({ expect }) => {
    const names = getScriptRuntimePackageNames();
    expect(names).toContain('@dxos/plugin-game');
    expect(names).not.toContain('@dxos/plugin-game/Game');
    expect(names.filter((name) => name === '@dxos/plugin-game')).toHaveLength(1);
  });

  test('a package.json declaring every runtime package misses nothing', ({ expect }) => {
    const [first, ...rest] = getScriptRuntimePackageNames();
    const devDependencies = Object.fromEntries(rest.map((name) => [name, '*']));
    expect(getMissingScriptRuntimeDependencies({ dependencies: { [first]: '*' }, devDependencies })).toEqual([]);
  });

  test('reports the runtime packages a package.json does not declare', ({ expect }) => {
    const [first, ...rest] = getScriptRuntimePackageNames();
    expect(
      getMissingScriptRuntimeDependencies({ devDependencies: Object.fromEntries(rest.map((name) => [name, '*'])) }),
    ).toEqual([first]);
  });
});
