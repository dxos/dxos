//
// Copyright 2026 DXOS.org
//

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { DebugOperation } from '#types';

const SKILL_KEY = 'org.dxos.skill.testAccount';

const operations = [DebugOperation.CreateTestAccount];

const make = () =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Test account',
    description: trim`
      Create a DXOS test account for the user's identity, so features that need an account work in a dev or preview
      environment. Enable when the user asks for a test account, or when something fails because there is no account,
      such as "Calls need a DXOS account."
    `,
    agentCanEnable: true,
    tools: Skill.toolDefinitions({ operations }),
    instructions: Template.make({
      source: trim`
        You can create a DXOS test account for the user's identity.

        - It needs no invitation and no email confirmation. Leave the address out unless the user names one.
        - An address looks like test+name@dxos.org. Reusing one moves its account to this identity, away from
          whichever identity had it.
        - An identity that already has an account keeps it: the result then says created is false. Tell the user.
        - It works in dev and preview environments only. If it fails in production, say so; the user needs an
          invitation there.
        - Once it succeeds, the feature that needed the account works without a reload.
      `,
    }),
  });

const skill: Skill.Definition = {
  key: SKILL_KEY,
  make,
};

export default skill;
