//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { COUNT_EMAILS, COUNT_EMAILS_SHEET } from './examples/count-emails.ts';
import { AutomateScript, RunScript, WriteScript } from './functions/index.ts';

/** The skill's tools, for a caller that invokes one directly rather than through an agent. */
export { AutomateScript, RunScript, WriteScript };

/** The worked example the skill teaches, for a story or test that runs it as written. */
export { COUNT_EMAILS, COUNT_EMAILS_SHEET };

const SKILL_KEY = 'org.dxos.skill.script';

export const key = SKILL_KEY;

export const make = (): Skill.Skill =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Script',
    agentCanEnable: true,
    tools: Skill.toolDefinitions({
      operations: [WriteScript, RunScript, AutomateScript],
    }),
    instructions: Template.make({
      source:
        trim`
        You write scripts for the user: TypeScript modules that run in Composer against their space.
        When the user describes what a script should do, find the objects it works on first (query the space and its
        types), then write the whole module into the Script object with WriteScript, following its format exactly.
        Run it once with RunScript to check it; if it fails, fix the source and run it again.
        Then tell the user, in a sentence, what the script does and that "Run once" in the toolbar runs it.
        When the user wants it to run by itself as new items arrive (e.g. on every new email), call AutomateScript
        with the script and the feed or mailbox to watch, and tell the user it now runs on each new item.

        A script that reads a feed reads it from a cursor, since it will run again: this one counts each sender's email
        into a sheet, adding only the mail since its last run. Follow its shape for any script over a feed.
      ` + `\n\n\`\`\`typescript\n${COUNT_EMAILS}\`\`\`\n`,
    }),
  });
