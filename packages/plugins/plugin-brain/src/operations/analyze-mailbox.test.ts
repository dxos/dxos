//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Trace from '@dxos/compute/Trace';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import { ScriptedExtractor } from '@dxos/pipeline-conversation/testing';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import { Message } from '@dxos/types';

import analyzeMailbox from './analyze-mailbox.ts';

const makeMessage = (day: number, sender: string) =>
  Obj.make(Message.Message, {
    created: `2026-06-0${day}T00:00:00.000Z`,
    sender: { name: sender, email: `${sender.toLowerCase()}@example.com` },
    blocks: [{ _tag: 'text', text: `I own part ${day}.` }],
  });

describe('BrainOperation.AnalyzeMailbox', () => {
  it.live('reads every email once, whatever order the feed holds them in, and reports progress', () => {
    const requests: string[] = [];
    const respond = ScriptedExtractor.make();
    const events: { key: string; payload: unknown }[] = [];
    const TestLayer = Layer.mergeAll(
      TestDatabaseLayer({ types: [Mailbox.Mailbox, Feed.Feed, Message.Message] }),
      MemorySqlite.layerMemory,
      ScriptedLanguageModel.scriptedAiService((request) => {
        requests.push(request.text);
        return respond(request);
      }),
      Layer.succeed(Trace.TraceService, {
        write: (event, payload) => void events.push({ key: event.key, payload }),
      }),
    );
    return Effect.gen(function* () {
      const mailbox = yield* Database.add(Mailbox.make({ name: 'Inbox' }));
      const feed = yield* Database.load(mailbox.feed);
      yield* Feed.append(feed, [makeMessage(3, 'Cy'), makeMessage(2, 'Bob'), makeMessage(1, 'Alice')]);

      const input = { mailbox: Ref.make(mailbox), pageSize: 2 };
      expect(yield* analyzeMailbox.handler(input)).toEqual({ processed: 3, facts: 3 });
      expect(events.at(-2)?.payload).toMatchObject({ progress: { current: 3, total: 3 } });
      const asked = requests.length;
      expect(yield* analyzeMailbox.handler(input)).toEqual({ processed: 0, facts: 0 });
      expect(requests).toHaveLength(asked);
      const memory = yield* MemoryService.MemoryService;
      expect(yield* memory.query(MemoryQuery.facts())).toHaveLength(3);
    }).pipe(Effect.provide(TestLayer));
  });
});
