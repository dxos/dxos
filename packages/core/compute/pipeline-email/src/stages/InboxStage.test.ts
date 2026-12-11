//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { AiService } from '@dxos/ai';
import { Database, Filter } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import * as EffectEx from '@dxos/effect/EffectEx';
import { type Stage } from '@dxos/pipeline';
import { Message, Organization, Person, Task, TaskSet } from '@dxos/types';

import * as InboxStage from './InboxStage.ts';

/** A model that answers every call with `reply`, and counts the calls. */
const countingModel = (reply: string) => {
  const calls = { count: 0 };
  const layer = Layer.succeed(
    AiService.AiService,
    AiService.make({
      languageModel: () =>
        Layer.effect(
          LanguageModel.LanguageModel,
          LanguageModel.make({
            generateText: () =>
              Effect.sync(() => {
                calls.count++;
                return [{ type: 'text', text: reply }];
              }),
            streamText: () => Stream.empty,
          }),
        ),
    }),
  );
  return { calls, layer };
};

const message = (email: string, text: string, props: Partial<Message.Message> = {}) =>
  Message.make({ created: new Date().toISOString(), sender: { email }, blocks: [{ _tag: 'text', text }], ...props });

describe('InboxStage', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({
      types: [Message.Message, Organization.Organization, Person.Person, Task.Task, TaskSet.TaskSet],
    }));
  });

  afterEach(async () => {
    await builder.close();
  });

  const drain = <E>(
    stage: Stage.Stage<Message.Message, Message.Message, E, Database.Service | AiService.AiService>,
    messages: Message.Message[],
    ai = countingModel('').layer,
  ) =>
    EffectEx.runPromise(
      Stream.runDrain(stage(Stream.fromIterable(messages))).pipe(Effect.provide(Layer.merge(Database.layer(db), ai))),
    );

  test('tasks: one model call per new message, and none for a message that already has a task', async ({ expect }) => {
    const taskSet = db.add(TaskSet.make({ name: 'Inbox tasks' }));
    const model = countingModel(JSON.stringify({ tasks: [{ title: 'Send the deck' }] }));
    const messages = [message('ada@corp.com', 'Can you send the deck?'), message('ben@corp.com', 'And the notes?')];

    await drain(InboxStage.tasks({ taskSet }), messages, model.layer);
    expect(model.calls.count).toBe(2);
    expect(taskSet.tasks).toHaveLength(2);

    await drain(InboxStage.tasks({ taskSet }), messages, model.layer);
    expect(model.calls.count).toBe(2);
    expect(taskSet.tasks).toHaveLength(2);
  });

  test('contacts: saves a correspondent and counts why the others were turned down', async ({ expect }) => {
    const rejected: InboxStage.Rejections = {};
    await drain(InboxStage.contacts({ correspondents: new Set(['ada@corp.com']), rejected }), [
      message('ada@corp.com', 'Hi'),
      message('stranger@elsewhere.com', 'Buy this'),
      message('noreply@corp.com', 'Your receipt'),
    ]);
    await db.flush({ indexes: true });
    const people = await EffectEx.runPromise(
      Database.query(Filter.type(Person.Person)).run.pipe(Effect.provide(Database.layer(db))),
    );
    expect(people.map((person) => person.emails?.[0]?.value)).toEqual(['ada@corp.com']);
    expect(rejected).toEqual({ 'not-a-correspondent': 1, 'automated': 1 });
  });

  test('senderCounts: adds the new mail to the totals read back, and writes the table once per page', async ({
    expect,
  }) => {
    // The table as a sheet's Get range answers it: the header, then a sender the user had already counted.
    const counts = InboxStage.parseCounts([
      ['Sender', 'Messages'],
      ['Ada@Corp.com', 2],
    ]);
    expect(counts).toEqual({ 'ada@corp.com': 2 });

    const writes: InboxStage.Counts[] = [];
    const save = (counts: InboxStage.Counts) => Effect.sync(() => void writes.push({ ...counts }));
    await drain(InboxStage.senderCounts({ counts, save }), [
      message('ada@corp.com', 'One'),
      message('ben@corp.com', 'Two'),
      message('ben@corp.com', 'Three'),
    ]);
    expect(writes).toEqual([{ 'ada@corp.com': 3, 'ben@corp.com': 2 }]);
    expect(InboxStage.countCells(writes[0])).toEqual({
      A1: 'Sender',
      B1: 'Messages',
      A2: 'ada@corp.com',
      B2: 3,
      A3: 'ben@corp.com',
      B3: 2,
    });

    // A run with no new mail writes nothing.
    await drain(InboxStage.senderCounts({ counts, save }), []);
    expect(writes).toHaveLength(1);

    // A page of two: the totals are saved after each page, so a run that fails later has saved the pages before.
    const paged: InboxStage.Counts[] = [];
    await drain(
      InboxStage.senderCounts({
        counts: {},
        size: 2,
        save: (counts) => Effect.sync(() => void paged.push({ ...counts })),
      }),
      [message('ada@corp.com', 'One'), message('ben@corp.com', 'Two'), message('ben@corp.com', 'Three')],
    );
    expect(paged).toEqual([
      { 'ada@corp.com': 1, 'ben@corp.com': 1 },
      { 'ada@corp.com': 1, 'ben@corp.com': 2 },
    ]);

    // A table recounted from the start blanks the rows of the longer table it replaces.
    expect(InboxStage.countCells({ 'ada@corp.com': 1 }, { rows: 4 })).toEqual({
      A1: 'Sender',
      B1: 'Messages',
      A2: 'ada@corp.com',
      B2: 1,
      A3: '',
      B3: '',
      A4: '',
      B4: '',
    });
  });

  test('summaries: one model call for the newest message of a thread, none for one already summarized', async ({
    expect,
  }) => {
    const first = message('ada@corp.com', 'Can we meet?', { threadId: 'thread-1', created: '2026-12-01T00:00:00Z' });
    const reply = message('ben@corp.com', 'Tuesday works.', { threadId: 'thread-1', created: '2026-12-02T00:00:00Z' });
    const thread = [first, reply];
    const saved: string[] = [];
    const save = (target: Message.Message, text: string) =>
      Effect.sync(() => {
        saved.push(`${target.id}:${text}`);
        return true;
      });
    const model = countingModel('They agreed to meet on Tuesday.');

    await drain(InboxStage.summaries({ prompt: 'Summarize.', threadOf: () => thread, save }), thread, model.layer);
    expect(model.calls.count).toBe(1);
    expect(saved).toEqual([`${reply.id}:They agreed to meet on Tuesday.`]);

    await drain(
      InboxStage.summaries({ prompt: 'Summarize.', threadOf: () => thread, summarized: new Set([reply.id]), save }),
      thread,
      model.layer,
    );
    expect(model.calls.count).toBe(1);
  });
});
