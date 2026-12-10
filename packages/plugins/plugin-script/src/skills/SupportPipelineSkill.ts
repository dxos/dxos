//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Skill from '@dxos/compute/Skill';
import * as Template from '@dxos/compute/Template';
import { trim } from '@dxos/util';

import { SUPPORT_INBOX } from './examples/index.ts';

const SKILL_KEY = 'org.dxos.skill.supportPipeline';

export const key = SKILL_KEY;

/**
 * Teaches the agent the support stages of `@dxos/pipeline-support`, for a pipeline over a support mailbox. Only text:
 * a host that adds that package to the script modules (`ScriptCapabilities.Modules`) contributes this skill with it,
 * and the Pipeline skill's tools build, test and enable the pipeline.
 */
export const make = (): Skill.Skill =>
  Skill.make({
    key: SKILL_KEY,
    name: 'Support pipeline',
    description:
      "Build a support inbox's pipeline from ready stages: match each sender to a person and an organization, read the message's questions and requests as facts, and file a task for each.",
    agentCanEnable: true,
    instructions: Template.make({
      source: [
        trim`
        A support inbox's pipeline is built from the stages of '@dxos/pipeline-support', with the Pipeline skill's
        tools (CreatePipeline, WriteScript, TestPipeline). Import them as
        \`import { SupportStage } from '@dxos/pipeline-support';\` and \`import { Pipeline, Source } from '@dxos/pipeline';\`.

        Declare the operation's input as \`input: Source.Input\`, and read the mailbox's feed with
        \`Source.feed(Query.type(Mailbox).reference('feed'), { name, cursor, filter: Filter.type(Message.Message) }, (messages) => ...)\`,
        where \`cursor\` is the handler's input field; the first argument is the feed or a query that finds it. Find
        the task list with
        \`yield* Database.query(Filter.type(TaskSet.TaskSet)).first.pipe(Effect.flatMap(Effect.fromOption))\`.
        The routine passes its position in the feed as \`cursor\`: each run reads only the mail that arrived since the
        last one, and the user sees each message move through the stages. Do not query the feed yourself.

        The stages, in this order (each after the one before it):
        - \`SupportStage.ingest()\`: always first; reads each message.
        - \`SupportStage.entities()\`: matches the sender to a Person and an Organization in the space, creating
          them when they are new.
        - \`SupportStage.facts()\`: reads the message's statements, questions and requests as facts, and stores them
          in the space's memory when the operation lists \`MemoryService.MemoryService\` (from \`@dxos/echo-memory\`)
          in its services.
        - \`SupportStage.triage({ taskSet })\`: files a task in the task list for each request and question.
        End the stream with \`Pipeline.run({ name })\`: the stages write what they make, so it needs no sink. Name the run for what the pipeline ends in (the task list's name).
        The script needs no output and prints nothing: \`output: Schema.Void\`.

        Build what the user asks for and no more: when they ask for the first stages only, write only those, and add a
        stage when they ask for it. Each pipeline's position belongs to its routine, so a changed script carries on
        from where the last run stopped. A test has no position: it reads all the mail in the feed and moves nothing.

        This is the whole pipeline, with every stage:
      `,
        `\`\`\`typescript\n${SUPPORT_INBOX}\`\`\``,
      ].join('\n\n'),
    }),
  });
