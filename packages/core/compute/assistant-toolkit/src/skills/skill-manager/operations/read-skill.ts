//
// Copyright 2026 DXOS.org
//

import * as Operation from '@dxos/compute/Operation';

import * as Documentation from '../Documentation.ts';
import { ReadSkill } from './definitions.ts';
import { enabledSkillsIfBound } from './enabled-skills.ts';

export default ReadSkill.pipe(
  Operation.withHandler((input) => Documentation.read(input, { enabledSkills: () => enabledSkillsIfBound })),
);
