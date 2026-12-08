//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import type * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';

import { Database } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { Pipeline, Stage } from '@dxos/pipeline';
import { Support, SupportStage } from '@dxos/pipeline-support';
import { type TaskSet } from '@dxos/types';

import { Contract, type EntityExtractor, type Researcher, type Responder } from '../contracts/index.ts';
import { makeRecorder } from '../processors/documents.ts';

/** Foreign-key source naming the message a task was created from. */
export const MESSAGE_KEY_SOURCE = SupportStage.MESSAGE_KEY_SOURCE;

/** One message handed to the pipeline. */
export type Input = SupportStage.Input;

/** A message and everything the stages before have found. */
export type Envelope = SupportStage.Envelope;

/** What happened to one question or request. */
export type Outcome = SupportStage.Outcome;

/** The processors the plugins provide, resolved by contract. */
export type Processors = {
  readonly entities: EntityExtractor.Implementation;
  readonly researcher: Researcher.Implementation;
  readonly responder: Responder.Implementation;
};

export type Options = {
  readonly db: Database.Database;
  /** URI of the mailbox the messages arrived in; drafts are filed against it. */
  readonly mailbox: string;
  /** The set tasks for people are filed in. */
  readonly taskSet: TaskSet.TaskSet;
  readonly processors: Processors;
  /** Stores facts in the space's memory. */
  readonly putFacts: (facts: readonly Fact.Fact[]) => Effect.Effect<void, unknown>;
  /** The stages to run, in pipeline order whatever order they are given in; all of them when absent. */
  readonly stages?: readonly Support.StageId[];
  /** Called as each stage of each message starts and ends. */
  readonly onStage?: (message: string, stage: Support.StageRun) => void;
  /** Time each stage waits before it runs, so a viewer can see the working row. */
  readonly stageDelay?: Duration.Input;
};

/**
 * The picked stages as one stream transform, built from the shared stages with the processors the plugins contribute.
 * A stage that fails marks its row failed and passes the message on, so one bad message never stops the stream.
 */
export const stages =
  ({ db, mailbox, taskSet, processors, putFacts, stages: picked = Support.STAGES, onStage, stageDelay }: Options) =>
  <E, R>(source: Stream.Stream<Input, E, R>): Stream.Stream<Envelope, E, R> => {
    const common: SupportStage.CommonOptions = { delay: stageDelay };
    // The stages say where each message stands through `Stage.report`, which a script's run writes to its trace.
    const reportItem = onStage
      ? (event: Stage.ItemEvent) =>
          Effect.sync(() => {
            const id = Support.STAGES.find((stage) => stage === event.stage);
            if (id !== undefined) {
              onStage(event.item, { id, status: event.status, ...(event.detail ? { detail: event.detail } : {}) });
            }
          })
      : undefined;
    const available: Record<Exclude<Support.StageId, 'ingest'>, SupportStage.Step> = {
      entities: SupportStage.entities({
        ...common,
        extract: ({ sender: { email, name } }) =>
          email
            ? processors.entities.extract({ sender: { email, name } })
            : Effect.fail(new Contract.ProcessorError({ message: 'The message has no sender address.' })),
      }),
      facts: SupportStage.facts({ ...common, put: putFacts }),
      research: SupportStage.research({ ...common, search: processors.researcher.research, put: putFacts }),
      respond: SupportStage.respond({
        ...common,
        respond: ({ message, question, evidence }) =>
          processors.responder.respond({
            mailbox,
            message: { ...message, sender: { email: message.sender.email ?? '', name: message.sender.name } },
            question,
            evidence: [...evidence],
          }),
      }),
      update: SupportStage.update({ ...common, record: makeRecorder(db) }),
      triage: SupportStage.triage({ ...common, taskSet }),
    };

    const steps = SupportStage.CATALOG.filter(({ id }) => picked.includes(id)).map(({ id }) => available[id]);
    return steps
      .reduce<Stream.Stream<Envelope, E, R | Database.Service>>(
        (stream, step) => step(stream),
        source.pipe(SupportStage.ingest()),
      )
      .pipe(Stream.provideService(Stage.ItemReporter, reportItem), Stream.provide(Database.layer(db)));
  };

/** Runs the pipeline over a stream of messages until the stream ends; `onDone` receives each finished message. */
export const run = <E, R>(
  source: Stream.Stream<Input, E, R>,
  options: Options,
  onDone: (envelope: Envelope) => void = () => {},
): Effect.Effect<void, E, R> =>
  source.pipe(stages(options), Pipeline.run({ sink: (envelope) => Effect.sync(() => onDone(envelope)) }));
