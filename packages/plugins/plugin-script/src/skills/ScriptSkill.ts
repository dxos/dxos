//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { COUNT_EMAILS, COUNT_EMAILS_SHEET } from './examples/index.ts';
import { AutomateScript, RunScript, WriteScript } from './functions/index.ts';

/** The skill's tools, for a caller that invokes one directly rather than through an agent. */
export { AutomateScript, RunScript, WriteScript };

/** A script for stories and tests to seed as written; the agent is never shown it, so it writes its own. */
export { COUNT_EMAILS, COUNT_EMAILS_SHEET };

const SKILL_KEY = 'org.dxos.skill.script';

export const key = SKILL_KEY;

export const make = (): Skill.Skill =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Script',
    // The skill catalog shows this before the skill is enabled, so a request for a routine finds it.
    description:
      "Write a custom routine as a script: a TypeScript module that runs in Composer, processes a feed's items (a mailbox's emails, say) with a pipeline, and can run on each new item.",
    agentCanEnable: true,
    tools: Skill.toolDefinitions({
      operations: [WriteScript, RunScript, AutomateScript],
    }),
    instructions: Template.make({
      source: trim`
        You write scripts for the user: TypeScript modules that run in Composer against their space.
        A routine that no existing operation can do is written as a script and attached with AutomateScript.
        When the user describes what a script should do, find the objects it works on first (query the space and its
        types), then write the whole module with WriteScript, following its format exactly: into the Script object the user
        has open or names, or, when there is none, omit the script and WriteScript creates one.
        If WriteScript returns advice, act on it before running the script, unless the user asked for what it flags.
        Run it once with RunScript to check it; if it fails, fix the source and run it again.
        Then tell the user, in a sentence, what the script does and that "Run once" in the toolbar runs it.
        When the user wants it to run by itself as new items arrive (e.g. on every new email), call AutomateScript
        with the script and the feed or mailbox to watch, and tell the user it now runs on each new item.

        If the script reads a feed (a mailbox's messages, say), write it so it can run again, unless the user asks for
        a different approach. It will run again, by hand or from a routine on each new item, even when the user only
        asks you to run it now:
        - Process the items with a @dxos/pipeline pipeline of stages rather than a hand-written loop.
        - Make a second run give the same result: replace what the last run wrote in one write (a sheet's whole table
          in one setRange, blanking rows left from the last run), or skip what it already did (a task already filed).
        WriteScript's description shows a whole script written this way; follow its shape.
      `,
    }),
  });
