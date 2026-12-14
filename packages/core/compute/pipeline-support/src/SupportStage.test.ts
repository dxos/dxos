//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Stream from 'effect/Stream';
import { afterEach, beforeEach, describe, test } from 'vitest';

import { Database, Filter, Obj } from '@dxos/echo';
import { type EchoDatabase } from '@dxos/echo-client';
import { EchoTestBuilder } from '@dxos/echo-client/testing';
import { type Fact } from '@dxos/echo-memory';
import * as EffectEx from '@dxos/effect/EffectEx';
import { Pipeline, Stage } from '@dxos/pipeline';
import { DraftMessage, Message, Organization, Person, Task, TaskSet } from '@dxos/types';

import * as Confidence from './Confidence.ts';
import * as Documents from './Documents.ts';
import * as Draft from './Draft.ts';
import * as Support from './Support.ts';
import * as SupportStage from './SupportStage.ts';
import * as Terms from './Terms.ts';

const topicsOf = Terms.matcher([{ name: 'Queues', aliases: ['Queue'] }, { name: 'R2' }]);

const PASSAGES = Documents.passagesOf({
  document: 'echo:///queues',
  title: 'Queues',
  content: '# Queues\n\n## Limits\n\nThe largest message a queue accepts is 128 KB.\n',
});

/** A post in a Discord channel: an author with a name and no address, and no subject. */
const post = (name: string, text: string) =>
  Message.make({ created: '2026-12-01T10:00:00.000Z', sender: { name }, blocks: [{ _tag: 'text', text }] });

/** A message in a mailbox. */
const mail = (email: string, name: string, subject: string, text: string) =>
  Message.make({
    created: '2026-12-01T10:00:00.000Z',
    sender: { email, name },
    blocks: [{ _tag: 'text', text }],
    properties: { subject },
  });

describe('SupportStage', () => {
  let builder: EchoTestBuilder;
  let db: EchoDatabase;
  let taskSet: TaskSet.TaskSet;

  beforeEach(async () => {
    builder = await new EchoTestBuilder().open();
    ({ db } = await builder.createDatabase({
      types: [Message.Message, Organization.Organization, Person.Person, Task.Task, TaskSet.TaskSet],
    }));
    taskSet = db.add(TaskSet.make({ name: 'Support' }));
    await db.flush({ indexes: true });
  });

  afterEach(async () => {
    await builder.close();
  });

  /** Runs every stage over the messages and returns what they produced. */
  const run = async (messages: Message.Message[]) => {
    const facts: Fact.Fact[] = [];
    const notes = new Map<string, string>();
    const reported: Array<{ message: string; stage: { id: string; status: Stage.ItemStatus } }> = [];
    const envelopes: SupportStage.Envelope[] = [];
    const common: SupportStage.CommonOptions = {};
    const reportItem = (event: Stage.ItemEvent) =>
      Effect.sync(() => void reported.push({ message: event.item, stage: { id: event.stage, status: event.status } }));
    const put: SupportStage.PutFacts = (found) => Effect.sync(() => void facts.push(...found));
    for (const message of messages) {
      db.add(message);
    }
    await EffectEx.runAndForwardErrors(
      Stream.fromIterable(messages.map((message): SupportStage.Input => ({ message }))).pipe(
        SupportStage.ingest(),
        SupportStage.entities(common),
        SupportStage.facts({ ...common, put }),
        SupportStage.research({
          ...common,
          put,
          search: (query) => Effect.succeed(Confidence.findEvidence(query, PASSAGES, topicsOf)),
        }),
        // Any container's URI serves as the place drafts are filed against.
        SupportStage.respond({ ...common, respond: Draft.responder({ target: Obj.getURI(taskSet) }) }),
        SupportStage.update({
          ...common,
          record: ({ topic, lines }) =>
            Effect.sync(() => {
              const content = Documents.withNotes(notes.get(topic) ?? `# ${topic}`, lines);
              if (content === undefined) {
                return undefined;
              }
              notes.set(topic, content);
              return `echo:///${topic}`;
            }),
        }),
        SupportStage.triage({ ...common, taskSet }),
        Pipeline.run({ sink: (envelope) => Effect.sync(() => void envelopes.push(envelope)) }),
        Effect.provideService(Stage.ItemReporter, reportItem),
        Effect.provide(Database.layer(db)),
      ),
    );
    await db.flush({ indexes: true });
    const statuses = (message: Message.Message) =>
      Object.fromEntries(
        reported.filter((entry) => entry.message === message.id).map(({ stage }) => [stage.id, stage.status] as const),
      );
    return { facts, notes, envelopes, statuses };
  };

  test('a Discord post runs through every stage', async ({ expect }) => {
    const message = post('Noor Haddad', 'What is the largest message a queue accepts? Please raise our R2 quota.');
    const { facts, envelopes, statuses } = await run([message]);

    expect(statuses(message)).toEqual(Object.fromEntries(Support.STAGES.map((id) => [id, 'success'])));
    expect(facts.filter((fact) => fact.assertion.predicate !== 'mentions').map(Support.kindOf)).toEqual([
      'question',
      'request',
    ]);
    expect(facts[0].attribution?.agent).toBe('person:noor-haddad');

    // The author has no address, so the Person is made from the name, and no Organization.
    expect((await db.query(Filter.type(Person.Person)).run()).map((person) => person.fullName)).toEqual([
      'Noor Haddad',
    ]);
    expect(await db.query(Filter.type(Organization.Organization)).run()).toHaveLength(0);

    const drafts = (await db.query(Filter.type(Message.Message)).run()).filter((found) =>
      DraftMessage.instanceOf(found),
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].parentMessage).toBe(message.id);
    expect(drafts[0].properties?.to).toBeUndefined();
    expect(Message.extractText(drafts[0])).toContain('128 KB');

    expect((await db.query(Filter.type(Task.Task)).run()).map((task) => task.title)).toEqual([
      'Please raise our R2 quota.',
    ]);
    expect(envelopes[0].outcomes.map(({ decision }) => decision.kind)).toEqual(['draft', 'task']);
  });

  test('the same author is matched, not made twice', async ({ expect }) => {
    await run([post('Noor Haddad', 'Thanks.'), post('Noor Haddad', 'Thanks again.')]);
    expect(await db.query(Filter.type(Person.Person)).run()).toHaveLength(1);
  });

  test('mail and Discord posts run through the same stages', async ({ expect }) => {
    const email = mail('omar@tidewater.example', 'Omar Reyes', 'Retries', 'Can Queues retry a failed delivery?');
    const { notes, envelopes, statuses } = await run([email, post('Noor Haddad', 'Is R2 available in every region?')]);

    expect(statuses(email)).toMatchObject({ entities: 'success', update: 'success', triage: 'success' });
    expect((await db.query(Filter.type(Organization.Organization)).run()).map((found) => found.name)).toEqual([
      'Tidewater',
    ]);
    // Neither question is answered by the documents, so each is recorded under its topic and left to a person.
    expect(notes.get('Queues')).toContain('- Can Queues retry a failed delivery? (Omar Reyes, 2026-12-01)');
    expect(notes.get('R2')).toContain('- Is R2 available in every region? (Noor Haddad, 2026-12-01)');
    expect(envelopes.map(({ updated }) => updated)).toEqual([['echo:///Queues'], ['echo:///R2']]);
    expect(await db.query(Filter.type(Task.Task)).run()).toHaveLength(2);
  });

  test('a stage that fails marks the message and passes it on', async ({ expect }) => {
    const message = post('', 'Please call me.');
    const { statuses } = await run([message]);
    expect(statuses(message)).toMatchObject({ entities: 'failed', triage: 'success' });
    expect(await db.query(Filter.type(Task.Task)).run()).toHaveLength(1);
  });
});
