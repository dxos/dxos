//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';

import * as Documentation from '../Documentation.ts';
import { Search } from './definitions.ts';
import { enabledSkillsIfBound } from './enabled-skills.ts';

export default Search.pipe(
  Operation.withHandler((input) =>
    Documentation.search(input, {
      enabledSkills: () => enabledSkillsIfBound,
      types: Documentation.registeredTypes,
      disabledPlugins: Documentation.disabledPlugins,
    }),
  ),
);
