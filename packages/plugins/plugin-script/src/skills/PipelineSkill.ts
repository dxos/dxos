//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { COUNT_COMPANIES, COUNT_EMAILS_SHEET, SUPPORT_INBOX } from './examples/index.ts';
import { CreatePipeline, DeployPipeline, TestPipeline, WriteScript } from './functions/index.ts';

/** The skill's tools, for a caller that invokes one directly rather than through an agent. */
export { CreatePipeline, DeployPipeline, TestPipeline };

/** A pipeline's script for stories and tests to seed as written; the agent is never shown it. */
export { COUNT_COMPANIES, COUNT_EMAILS_SHEET, SUPPORT_INBOX };

const SKILL_KEY = 'org.dxos.skill.pipeline';

export const key = SKILL_KEY;

/**
 * Builds pipelines: routines that run their own script over a feed. Separate from the Script skill, which
 * writes a script the user already has, so a chat about one script is not offered the pipeline tools.
 */
export const make = (): Skill.Skill =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Pipeline',
    // The skill catalog shows this before the skill is enabled, so a request for a routine over a feed finds it.
    description:
      "Build a routine that works through a feed's items (a mailbox's emails, a channel's posts) as a pipeline: a script of named stages, tested on what the feed holds, that runs on each new item once the user enables it.",
    agentCanEnable: true,
    tools: Skill.toolDefinitions({
      operations: [CreatePipeline, WriteScript, TestPipeline, DeployPipeline],
    }),
    instructions: Template.make({
      source: trim`
        You build pipelines for the user. A pipeline is a routine that runs its own script over a feed (a mailbox's
        email, a channel's posts, a feed of news or prices): the user asks for one, you build and test it, they
        inspect the result and ask for changes, and they enable it so it runs on every new item.

        When the user asks for a pipeline, or for a routine that works through a feed's items (each email, each post):
        1. Find the feed it reads and the objects it writes (query the space and its types).
        2. Call CreatePipeline with a short name, the feed (or the mailbox that holds it) and the user's request
           as the description. It returns the pipeline and its empty script.
        3. Write the script with WriteScript, following its format exactly. Read the feed, then process the items
           with a @dxos/pipeline pipeline: one named stage per step (Stage.filter, Stage.map, Stage.batch), drained
           by Pipeline.run with a sink that is the one place that writes: the user sees each stage's counts and
           counts what reached the sink as the pipeline's outputs, so the sink is called once per thing it creates.
           Give Pipeline.run a name that says what the sink writes to (the task list's or sheet's name), which
           the user sees on the sink. A stage or sink that creates objects ends with Stage.created() (or
           Stage.created(count)), which shows the user how many artifacts that stage made.
           Name each stage for what it does ('asks-a-question', not 'step1'). The script runs
           again on every new item, so a second run must give the same result: replace what the last run wrote in one
           write (a sheet's whole table in one setRange), or skip what it already did.
        4. Call TestPipeline. It runs the script over everything the feed holds now and returns what the script
           printed, so have the script print how many items it read and wrote. If it fails, or the numbers are not
           what the request implies, fix the script and test again.
        5. Tell the user in two or three sentences what the pipeline does and what the test produced, and that
           Enable in the pipeline's toolbar makes it run on every new item. Do not enable it yourself.

        When the user asks for a change to a pipeline, rewrite its script with WriteScript and call TestPipeline
        again, then say what changed in the result. An enabled pipeline picks the new script up on its next run.
        When the change is another stage, add it to the pipeline's one chain rather than a second Pipeline.run: the
        user sees the chain as the pipeline. A stage that does its own work on the way (saves a contact, writes a
        summary) is a Stage.map that does it, ends with Stage.created(), and passes the item on. Place it by the items
        it acts on: work for every item (a contact, a summary) goes before the filters that narrow them; work for the
        items a filter keeps (a reply to an email that asks something) goes right after that filter, rather than
        repeating its test. A stage sees its items before the sink does, so a stage that makes one object per key (a
        document per organization) keeps its own record of the keys it has made, filled as it makes them, rather than
        reading what the sink writes. When another skill has instructions or a resource for the stage's work (the
        Inbox skill's for saving contacts, writing summaries or drafting replies; the CRM skill's for research
        documents or a sales funnel), read them and use the functions they name rather than writing your own rules.
        Call DeployPipeline only when the user asks you to enable or disable one.
      `,
    }),
  });
