//
// Copyright 2026 DXOS.org
//

import { BaseError } from '@dxos/errors';

/** `readRepositorySkill` found no such skill, or no repository to look in. */
export class RepositorySkillNotFoundError extends BaseError.extend(
  'RepositorySkillNotFoundError',
  'No such skill in the repository.',
) {}
