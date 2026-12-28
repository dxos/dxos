//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Schema from 'effect/Schema';

import * as MachineService from '@dxos/compute/MachineService';
import * as Operation from '@dxos/compute/Operation';
import * as Process from '@dxos/compute/Process';
import { Database } from '@dxos/echo';
import { Identity } from '@dxos/halo';
import { DXN } from '@dxos/keys';
import { trim } from '@dxos/util';

/** Reads one of the skills that the repository in the calling chat's working folder has for its agents. */
export const ReadRepositorySkill = Operation.make({
  meta: {
    key: DXN.make('org.dxos.operation.coding.readRepositorySkill'),
    name: 'Read Repository Skill',
    icon: 'ph--book-open-text--regular',
    description: trim`
      Returns the instructions of one of the skills of the repository this chat works in, as listed in the
      conversation. Call it before work the skill covers, and read the instructions to their end: when the output is
      cut, print the rest from where it stopped. These are files of the repository, not the skills you can enable.
    `,
  },
  services: [MachineService.MachineService, Process.ManagerService, Database.Service, Identity.Service],
  input: Schema.Struct({
    /** The skill's name as listed, or the name of its folder. */
    name: Schema.String.annotate({ description: 'The name of the skill, as listed.' }),
  }),
  /** Where the files it names are, then the text of its `SKILL.md`. */
  output: Schema.String,
});
