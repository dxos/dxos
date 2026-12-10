//
// Copyright 2026 DXOS.org
//

import { describe, expect, test } from 'vitest';

import {
  COUNT_COMPANIES,
  COUNT_EMAILS,
  FILE_FOLLOW_UPS,
  PER_ITEM_EXAMPLES,
  TEMPLATE_SCRIPTS,
} from '../examples/index.ts';
import { adviseScript } from './advice.ts';

describe('adviseScript', () => {
  test.each(Object.entries({ ...PER_ITEM_EXAMPLES, 'count-emails': COUNT_EMAILS }))(
    'says nothing about the %s example, which is written the recommended way',
    (_, source) => {
      expect(adviseScript(source)).toBeUndefined();
    },
  );

  // A routine template scaffolds these as written, so they must be what WriteScript would accept without a word.
  test.each(Object.entries(TEMPLATE_SCRIPTS))('says nothing about the %s template script', (_, source) => {
    expect(adviseScript(source)).toBeUndefined();
  });

  test('gives no pipeline advice on the count-companies recount, which reads the whole feed and writes once', () => {
    // It still gets the DXN advice: it finds the mailbox and sheet with `Filter.type(DXN.make(...))`.
    expect(adviseScript(COUNT_COMPANIES)).not.toMatch(/Pipeline\.run|Source\.feed|by hand/);
  });

  test('advises importing a type or operation the script looks up by DXN as it runs', () => {
    expect(adviseScript(`const Task = yield* Database.resolve('dxn:org.dxos.type.task');`)).toMatch(
      /Import it instead/,
    );
    expect(adviseScript(`yield* Database.query(Filter.type(DXN.make('org.dxos.type.task'))).run;`)).toMatch(
      /Import it instead/,
    );
    expect(adviseScript(`const object = yield* Database.resolve(uri);`)).toBeUndefined();
  });

  test('says nothing about a script that reads no feed', () => {
    expect(adviseScript(`const tasks = yield* Database.query(Filter.type(Task.Task)).run;`)).toBeUndefined();
  });

  test('advises a pipeline for a script over a feed that loops by hand', () => {
    const loop = `
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      for (const message of messages) { counts[message.sender.email] += 1; }
    `;
    expect(adviseScript(loop)).toMatch(/processes the items by hand/);
  });

  test('advises stages and Source.feed for a pipeline that works in its sink over a whole-feed read', () => {
    const advice = adviseScript(WORK_IN_SINK);
    expect(advice).toMatch(/per-item work in the sink of Pipeline.run/);
    expect(advice).toMatch(/must read through `Source.feed/);
    expect(advice).not.toMatch(/processes the items by hand/);
  });

  test('advises Source.feed, not stages, when the work is in a stage over a whole-feed read', () => {
    const inStage = WORK_IN_SINK.replace(
      "Pipeline.run({\n          name: 'contacts',\n          sink: (message) =>",
      "Stage.map('save-contact', (message) =>",
    ).replace(/\}\),\n {8}\}\),\n {6}\);/, "})),\n        Pipeline.run({ name: 'contacts' }),\n      );");
    const advice = adviseScript(inStage);
    expect(advice).not.toMatch(/in the sink/);
    expect(advice).toMatch(/Source.feed/);
  });

  test('says nothing about a whole-feed read used only for context', () => {
    expect(FILE_FOLLOW_UPS).toContain('Source.feed(');
    expect(
      adviseScript(`
        const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
        const correspondents = new Set(deriveCorrespondents(messages, []).map(({ email }) => email));
        yield* Source.feed(feed, { name: 'contacts' }, (items) => items.pipe(Stage.map('save', save), Pipeline.run({})));
      `),
    ).toBeUndefined();
  });
});

/** The shape a chat agent wrote for "extract contacts and orgs": a whole-feed read, and all its work in the sink. */
const WORK_IN_SINK = `
import { Pipeline } from '@dxos/pipeline';
import { buildContactGraph, deriveCorrespondents, senderSignals } from '@dxos/extractor-lib';

export default ExtractContacts.pipe(
  Operation.withHandler(() =>
    Effect.gen(function* () {
      const { db } = yield* Database.Service;
      const messages = yield* Feed.query(feed, Filter.type(Message.Message)).run;
      const correspondents = new Set(deriveCorrespondents(messages, []).map(({ email }) => email));
      yield* Stream.fromIterable(messages).pipe(
        Pipeline.run({
          name: 'contacts',
          sink: (message) =>
            Effect.gen(function* () {
              const signals = senderSignals(message);
              const outbound = correspondents.has(message.sender.email) || !signals.automated;
              console.log('sender', message.sender.email, outbound);
              const { contact, organization } = yield* buildContactGraph(message.sender, db, { signals: { ...signals, outbound } });
              if (organization) db.add(organization);
              if (contact) db.add(contact);
            }),
        }),
      );
    }),
  ),
);
`;
