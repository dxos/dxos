//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Option from 'effect/Option';
import * as Schema from 'effect/Schema';
import { evalite } from 'evalite';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

import { makeCodeModeTurnProducer } from '@dxos/agent-code-mode';
import * as Capability from '@dxos/app-framework/Capability';
import * as SampleSpace from '@dxos/app-toolkit/SampleSpace';
import { FeedTraceSink } from '@dxos/compute-runtime';
import * as Routine from '@dxos/compute/Routine';
import * as Script from '@dxos/compute/Script';
import * as Trace from '@dxos/compute/Trace';
import * as Trigger from '@dxos/compute/Trigger';
import { Database, Filter, Obj, Query, Ref } from '@dxos/echo';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';
import * as CrmPlugin from '@dxos/plugin-crm/CrmPlugin';
import * as TriageSpace from '@dxos/plugin-debug/TriageSpace';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as MarkdownPlugin from '@dxos/plugin-markdown/MarkdownPlugin';
import * as PipelineSkill from '@dxos/plugin-script/PipelineSkill';
import * as ScriptPlugin from '@dxos/plugin-script/ScriptPlugin';
import * as TasksPlugin from '@dxos/plugin-tasks/TasksPlugin';
import { Message, Task } from '@dxos/types';

import { completedBlocks } from '../assertions.ts';
import { EvalRunError } from '../errors.ts';
import { createEvalRunner } from '../runner.ts';
import * as Scorer from '../Scorer.ts';
import { getDefaultSkills } from '../skills.ts';

/**
 * A user asked code mode for an inbox pipeline and it took far too many steps. This replays that request on the
 * "Inbox triage" template, as the app runs it (code mode's default dialect, as an agent session, with the Pipeline
 * skill bound), grades that a pipeline with the four requested stages exists over the mailbox, and records how many
 * `eval` calls and model turns it took: the step count is what this eval is for.
 */
const PROMPT = 'create a pipeline that would extract orgs, contacts, tasks and summarize emails from my inbox';

/** A whole session runs 15 to 21 minutes, most of it spent writing and rewriting the script, so it needs room. */
const TIMEOUT = 25 * 60 * 1_000;

/** The last segment of a ref's URI: the object id, whichever URI form the ref carries. */
const refTarget = (ref: Ref.Ref<unknown> | undefined): string | undefined =>
  ref ? String(ref.uri).split(/[:/]/).filter(Boolean).at(-1) : undefined;

/** Each requested piece of work, and the words a stage doing it would be named with. */
const STAGES: { name: string; pattern: RegExp }[] = [
  { name: 'organizations', pattern: /org(anization)?s?\b|compan(y|ies)/i },
  { name: 'contacts', pattern: /contacts?|person|people/i },
  { name: 'tasks', pattern: /tasks?\b/i },
  { name: 'summaries', pattern: /summar(y|ies|ize|ise)/i },
];

/** The pipelines the run left over the seeded mailbox's feed, with each one's script source. */
const pipelines = Scorer.shared(
  Effect.gen(function* () {
    const [mailbox] = yield* Database.query(Query.select(Filter.type(Mailbox.Mailbox))).run;
    const feedId = refTarget(mailbox?.feed);
    const routines = yield* Database.query(Query.select(Filter.type(Routine.Routine))).run;
    return yield* Effect.forEach(
      routines.filter((routine) => routine.pipeline === true),
      (routine) =>
        Effect.gen(function* () {
          const triggers = yield* Effect.forEach(routine.triggers, (ref) => Database.load(ref));
          const mailboxTriggers = triggers.filter(
            (trigger: Trigger.Trigger) => trigger.spec?.kind === 'feed' && refTarget(trigger.spec.feed) === feedId,
          );
          const runnable = Routine.runnableRef(routine);
          const script = runnable ? yield* Database.load(runnable) : undefined;
          const source = Obj.instanceOf(Script.Script, script) ? (yield* Database.load(script.source)).content : '';
          return {
            name: routine.name,
            overMailbox: mailboxTriggers.length > 0,
            triggerIds: mailboxTriggers.map((trigger) => trigger.id),
            source,
          };
        }),
    );
  }),
);

/** The source of the first pipeline over the mailbox, or nothing. */
const mailboxPipelineSource = pipelines.pipe(
  Effect.map((found) => found.find(({ overMailbox }) => overMailbox)?.source ?? ''),
);

/** The source without its comments, so words in a comment never read as code. */
const stripComments = (source: string): string => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

/** The `Stage.*(name, …)` names the source declares in code. */
const stageNames = (source: string): string[] =>
  [...stripComments(source).matchAll(/Stage\.\w+\(\s*['"`]([^'"`]+)['"`]/g)].map(([, name]) => name);

/**
 * Whether a pipeline over the mailbox ran to a successful end: its trigger's trace history, which a
 * TestPipeline run is attributed to, holds an operation that ended in success.
 */
const pipelineRanSuccessfully = pipelines.pipe(
  Effect.flatMap((found) =>
    Effect.gen(function* () {
      const triggerIds = new Set(found.flatMap(({ triggerIds }) => triggerIds));
      yield* FeedTraceSink.flush();
      const feed = yield* FeedTraceSink.getOrCreateTraceFeed();
      const messages = yield* Database.query(Query.select(Filter.type(Trace.Message)).from(feed)).run;
      const runs = messages.filter((message) => {
        const trigger = refTarget(message.meta.trigger);
        return trigger !== undefined && triggerIds.has(trigger);
      });
      const succeeded = runs.some((message) =>
        message.events.some((event) => Trace.isOfType(Trace.OperationEnd, event) && event.data.outcome === 'success'),
      );
      return { succeeded, tracedMessages: runs.length };
    }),
  ),
);

/**
 * Where each run's trajectory lands. The transcript's telemetry is cut at a size cap after a dozen calls, so the
 * trajectory is read off the space's trace feed instead, which holds every block whole. Untracked, as transcripts are.
 */
const TRAJECTORIES = resolve(import.meta.dirname, '../../.artifacts/trajectories');

/** One step of the session, in order: the assistant's text, an `eval` call's code, or its result. */
type Step =
  | { kind: 'text'; text: string }
  | { kind: 'call'; id: string; title?: string; code: string }
  | { kind: 'result'; id: string; error?: string; result?: unknown };

/** A tool call's input as JSON, or the raw string when it is not JSON. */
const parseInput = (input: string): unknown =>
  Option.getOrElse(Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))(input), () => input);

/** The session's blocks as steps, so a reader can sort every call by what it was for. */
const trajectory = completedBlocks().pipe(
  Effect.map((blocks) =>
    blocks.flatMap(({ role, block }): Step[] => {
      switch (block._tag) {
        case 'text':
          return role === 'assistant' && block.text.trim().length > 0 ? [{ kind: 'text', text: block.text }] : [];
        case 'toolCall': {
          const parsed = parseInput(block.input);
          const fields = typeof parsed === 'object' && parsed !== null ? parsed : {};
          return [
            {
              kind: 'call',
              id: block.toolCallId,
              title: 'title' in fields && typeof fields.title === 'string' ? fields.title : undefined,
              code: 'code' in fields && typeof fields.code === 'string' ? fields.code : block.input,
            },
          ];
        }
        case 'toolResult':
          return [{ kind: 'result', id: block.toolCallId, error: block.error, result: block.result }];
        default:
          return [];
      }
    }),
  ),
);

const task = createEvalRunner({
  name: 'Inbox pipeline — orgs, contacts, tasks and summaries',
  instructions: PROMPT,
  input: Schema.Null,
  output: Schema.Unknown,
  skills: () => [...getDefaultSkills(), Ref.make(PipelineSkill.make())],
  plugins: [ScriptPlugin.make(), TasksPlugin.make(), CrmPlugin.make(), MarkdownPlugin.make()],
  types: [Routine.Routine, Trigger.Trigger, Script.Script, Task.Task, Message.Message, ...TriageSpace.make().schemas],
  makeTurnProducer: makeCodeModeTurnProducer(),
  agentSession: true,
  timeout: TIMEOUT,
  gradeIncomplete: true,
  scored: true,
  seed: ({ spaceId }) =>
    Effect.gen(function* () {
      // The template writes into a real space, the way the create-space dialog applies it.
      const client = yield* Capability.get(ClientCapabilities.Client);
      const space = client.spaces.get(spaceId);
      if (!space) {
        return yield* Effect.fail(new EvalRunError({ message: `Space not found: ${spaceId}` }));
      }
      yield* SampleSpace.applyTo(TriageSpace.make(), space);
      return {};
    }),
});

evalite('Inbox pipeline — orgs, contacts, tasks and summaries', {
  data: [{ input: null }],
  task,
  columns: ({ output }) => [
    { label: 'Seconds', value: String(Math.round(output.durationMillis / 1_000)) },
    {
      label: 'Reply',
      value: typeof output.agentOutput === 'string' ? output.agentOutput : JSON.stringify(output.agentOutput),
    },
  ],
  scorers: Scorer.toEvalite([
    Scorer.make({
      name: 'pipeline-over-mailbox',
      description: "A Routine marked as a pipeline exists, triggered by the seeded mailbox's feed.",
      score: pipelines.pipe(Effect.map((found) => found.some(({ overMailbox }) => overMailbox))),
    }),
    Scorer.make({
      name: 'pipeline-runs-stages',
      description: "The pipeline's script runs a @dxos/pipeline chain of named stages.",
      score: mailboxPipelineSource.pipe(
        Effect.map((source) => /Pipeline\.run\s*\(/.test(source) && stageNames(source).length > 0),
      ),
    }),
    Scorer.make({
      name: 'pipeline-has-requested-stages',
      description:
        'The script declares a stage for each requested piece of work: organizations, contacts, tasks and summaries.',
      score: mailboxPipelineSource.pipe(
        Effect.map((source) => {
          const stages = stageNames(source);
          const covered = STAGES.filter(({ pattern }) => stages.some((stage) => pattern.test(stage))).map(
            ({ name }) => name,
          );
          return { score: covered.length / STAGES.length, metadata: { covered, stages } };
        }),
      ),
    }),
    Scorer.make({
      name: 'pipeline-tested',
      description:
        "The mailbox pipeline ran to a successful end, as its trigger's trace history records a TestPipeline run.",
      score: pipelineRanSuccessfully.pipe(
        Effect.map(({ succeeded, tracedMessages }) => ({ score: succeeded, metadata: { tracedMessages } })),
      ),
    }),
    Scorer.make({
      name: 'eval-calls',
      description: 'The `eval` calls the session made, with how many failed: full marks up to 4, none at 25.',
      score: Scorer.invocations.pipe(
        Effect.map((invocations) => ({
          score: Scorer.withinBudget(invocations.length, 4, 25),
          metadata: { evalCalls: invocations.length, failedEvalCalls: invocations.filter(Scorer.failedCall).length },
        })),
      ),
    }),
    Scorer.make({
      name: 'agent-turns',
      description: "The agent's own model round trips: full marks up to 5, none at 25.",
      score: Effect.gen(function* () {
        const { modelCalls } = yield* Scorer.Run;
        // The pipeline's script calls a model too when it is tested; those calls are the script's work, not the agent's.
        const agentModel = modelCalls[0]?.model;
        const turns = modelCalls.filter((call) => call.model === agentModel).length;
        return { score: Scorer.withinBudget(turns, 5, 25), metadata: { turns, modelCalls: modelCalls.length } };
      }),
    }),
    Scorer.toolCallSuccess(),
    Scorer.make({
      name: 'trajectory-recorded',
      description: "Writes the session's steps to .artifacts/trajectories for diagnosis; passes once written.",
      score: Effect.gen(function* () {
        const steps = yield* trajectory;
        const path = join(TRAJECTORIES, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
        yield* Effect.promise(async () => {
          await mkdir(TRAJECTORIES, { recursive: true });
          await writeFile(path, JSON.stringify(steps, null, 2));
        });
        // A turn whose model stream fails ends the session with no reply and no error: this marks such a run.
        const endedWithReply = steps.at(-1)?.kind === 'text';
        return { score: true, metadata: { path, steps: steps.length, endedWithReply } };
      }),
    }),
  ]),
});
