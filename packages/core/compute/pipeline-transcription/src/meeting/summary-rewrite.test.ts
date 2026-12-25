//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Stream from 'effect/Stream';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { generateName } from '@dxos/display-name';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { Space } from '@dxos/halo';
import { EntityId, IdentityDid } from '@dxos/keys';
import { Cursor } from '@dxos/link';
import { Pipeline } from '@dxos/pipeline';
import { Text } from '@dxos/schema';
import { Organization, Outline, Person, Transcript } from '@dxos/types';

import { SummaryError } from './errors.ts';
import { rewrite } from './summary-rewrite.ts';
import * as TranscriptFeed from './TranscriptFeed.ts';
import * as Workspace from './Workspace.ts';

const TestLayer = TestDatabaseLayer({
  types: [
    Cursor.Cursor,
    Feed.Feed,
    Organization.Organization,
    Outline.Outline,
    Person.Person,
    Text.Text,
    ...TranscriptFeed.types,
  ],
});

describe('SummaryStage.rewrite', () => {
  it.effect(
    'interleaves the lines with the outline that followed them, and writes the whole answer',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(['- Billing\n  - moves on 2 November', '- Billing\n  - moves on 16 November']);

      yield* meeting.say('Billing moves on the second.');
      expect(yield* meeting.summarize(ai)).toMatchObject({ read: 1, summarized: 1 });
      expect(meeting.content()).toBe('- Billing\n  - moves on 2 November');

      yield* meeting.say('No, the sixteenth.', 'Agreed.');
      expect(yield* meeting.summarize(ai)).toMatchObject({ summarized: 2 });
      expect(meeting.content()).toBe('- Billing\n  - moves on 16 November');

      expect(requests).toEqual([
        [['user', '"Astrid Holm": "Billing moves on the second."']],
        [
          ['user', '"Astrid Holm": "Billing moves on the second."'],
          ['assistant', '- Billing\n  - moves on 2 November'],
          ['user', '"Astrid Holm": "No, the sixteenth."\n"Astrid Holm": "Agreed."'],
        ],
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'names a speaker known by DID alone as the space does',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(['- Billing', '- Billing']);
      const [sam, unnamed, stranger] = [IdentityDid.random(), IdentityDid.random(), IdentityDid.random()];
      const members = Layer.mock(Space.Service, {
        members: () =>
          Stream.make<Space.Member[][]>([
            { did: sam, identityKey: '0a0b0c', displayName: 'Sam Rivera', role: 'admin', online: true },
            { did: unnamed, identityKey: '0a0b0c', role: 'edit', online: true },
          ]),
      });

      yield* Effect.forEach([sam, unnamed, stranger], (identityDid) =>
        meeting.sayAs({ id: identityDid, actor: { identityDid } }, 'Billing first.'),
      );
      yield* meeting.summarize(ai).pipe(Effect.provide(members));
      expect(requests[0]).toEqual([
        [
          'user',
          [
            '"Sam Rivera": "Billing first."',
            `${JSON.stringify(generateName('0a0b0c'))}: "Billing first."`,
            '"Unknown": "Billing first."',
          ].join('\n'),
        ],
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'gives the model ids for links, and the outline URIs',
    Effect.fnUntraced(function* () {
      const omar = yield* Database.add(Obj.make(Person.Person, { fullName: 'Omar Haddad' }));
      const okapi = yield* Database.add(Obj.make(Organization.Organization, { name: 'Okapi Payments' }));
      const meeting = yield* makeMeeting();
      const { ai, requests, systems } = script([
        '- [Okapi](c2) audit, by [Omar](c1), not [Nadia](c9)',
        '- [Okapi](c2) audit done',
      ]);

      yield* meeting.say('Omar audits Okapi.');
      yield* meeting.summarize(ai);
      expect(systems[0]).toContain('c1 person "Omar Haddad"');
      expect(systems[0]).toContain('c2 organization "Okapi Payments"');
      expect(meeting.content()).toBe(
        `- [Okapi](${Obj.getURI(okapi)}) audit, by [Omar](${Obj.getURI(omar)}), not Nadia`,
      );
      expect(yield* meeting.snapshots()).toMatchObject([
        { text: meeting.content(), document: Ref.make(meeting.outline) },
      ]);

      yield* meeting.say('It is done.');
      yield* meeting.summarize(ai);
      expect(requests[1][1]).toEqual(['assistant', '- [Okapi](c2) audit, by [Omar](c1), not Nadia']);
      expect(meeting.content()).toBe(`- [Okapi](${Obj.getURI(okapi)}) audit done`);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'makes no request when only a snapshot is new',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(['- Billing']);
      yield* meeting.say('Billing first.');
      yield* meeting.summarize(ai);

      expect(yield* meeting.summarize(ai)).toMatchObject({ read: 2, summarized: 0 });
      expect(requests).toHaveLength(1);
      expect(yield* meeting.snapshots()).toHaveLength(1);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'leaves lines that arrive during a request to the next run',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const services = yield* Effect.context<Database.Service>();
      const { ai, requests } = script(['- Billing', '- Billing\n- Cache'], {
        gate: (index) =>
          index === 0 ? Effect.runPromiseWith(services)(meeting.say('Then the cache.')) : Promise.resolve(),
      });
      const [billing] = yield* meeting.say('Billing first.');
      expect(yield* meeting.summarize(ai)).toMatchObject({ read: 1, summarized: 1 });
      // The snapshot landed after the second line, and says that it covers only the first.
      expect((yield* meeting.entries()).map(({ content }) => content._tag)).toEqual([
        'utterance',
        'utterance',
        'outline',
      ]);
      expect(yield* meeting.snapshots()).toMatchObject([{ through: billing }]);

      expect(yield* meeting.summarize(ai)).toMatchObject({ summarized: 1 });
      expect(requests[1]).toEqual([
        ['user', '"Astrid Holm": "Billing first."'],
        ['assistant', '- Billing'],
        ['user', '"Astrid Holm": "Then the cache."'],
      ]);
      expect(meeting.content()).toBe('- Billing\n- Cache');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'builds on the text a person changed between two runs',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting('- Agenda from Lucia');
      const { ai, requests } = script(['- Agenda from Lucia\n- Billing', '- Agenda\n- Billing\n- Cache']);
      yield* meeting.say('Billing first.');
      yield* meeting.summarize(ai);
      expect(requests[0][1]).toEqual(['assistant', '- Agenda from Lucia']);

      yield* meeting.edit('- Agenda\n- Billing');
      yield* meeting.say('Then the cache.');
      yield* meeting.summarize(ai);
      expect(requests[1]).toEqual([
        ['user', '"Astrid Holm": "Billing first."'],
        ['assistant', '- Agenda\n- Billing'],
        ['user', '"Astrid Holm": "Then the cache."'],
      ]);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'asks again when a person changes the outline during the request',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting('- Agenda');
      const services = yield* Effect.context<Database.Service>();
      const { ai, requests } = script(['- Agenda\n- Billing', '- Agenda by Lucia\n- Billing'], {
        gate: (index) =>
          index === 0 ? Effect.runPromiseWith(services)(meeting.edit('- Agenda by Lucia')) : Promise.resolve(),
      });
      yield* meeting.say('Billing first.');
      yield* meeting.summarize(ai);
      expect(requests.map((request) => request[1][1])).toEqual(['- Agenda', '- Agenda by Lucia']);
      expect(meeting.content()).toBe('- Agenda by Lucia\n- Billing');
      expect(yield* meeting.snapshots()).toHaveLength(1);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'does not write over a person who keeps typing',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting('- 0');
      const services = yield* Effect.context<Database.Service>();
      const { ai } = script(['- a', '- b', '- c', '- d'], {
        gate: (index) => Effect.runPromiseWith(services)(meeting.edit(`- ${index + 1}`)),
      });
      yield* meeting.say('Billing first.');
      expect(yield* Effect.flip(meeting.summarize(ai))).toBeInstanceOf(SummaryError);
      expect(meeting.content()).toBe('- 4');
      expect(yield* meeting.snapshots()).toHaveLength(0);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'drops old outlines several at a time, so the prompt otherwise only grows',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(Array.from({ length: 11 }, (_, index) => `- outline ${index}`));
      for (let index = 0; index < 11; index++) {
        yield* meeting.say(`line ${index}`);
        yield* meeting.summarize(ai);
      }

      const outlines = requests.map((request) => request.filter(([role]) => role === 'assistant').length);
      expect(outlines).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 3, 4]);
      expect(requests[9].slice(0, 2)).toEqual([
        ['user', '"Astrid Holm": "line 6"'],
        ['assistant', '- outline 6'],
      ]);
      for (const index of [8, 10]) {
        expect(requests[index].slice(0, requests[index - 1].length)).toEqual(requests[index - 1]);
      }
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'catches up on a long transcript a page at a time, each request continuing the one before',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(['- first', '- second']);
      yield* meeting.say(...Array.from({ length: 41 }, (_, index) => `line ${index}`));
      expect(yield* meeting.summarize(ai)).toMatchObject({ summarized: 41 });
      expect(requests[1].slice(1)).toEqual([
        ['assistant', '- first'],
        ['user', '"Astrid Holm": "line 40"'],
      ]);
      expect(meeting.content()).toBe('- second');
      expect(yield* meeting.snapshots()).toHaveLength(2);
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'keeps the outline when requests fail, and summarizes the same lines in the next run',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting('- Agenda');
      yield* meeting.say('Billing first.');
      const failing = script([FAILURE, FAILURE]);
      expect(yield* Effect.flip(meeting.summarize(failing.ai))).toBeInstanceOf(SummaryError);
      expect(failing.requests).toHaveLength(2);
      expect(meeting.content()).toBe('- Agenda');
      expect(yield* meeting.snapshots()).toHaveLength(0);
      expect(meeting.cursor.max).toBeUndefined();

      const working = script(['- Agenda\n- Billing']);
      expect(yield* meeting.summarize(working.ai)).toMatchObject({ summarized: 1 });
      expect(meeting.content()).toBe('- Agenda\n- Billing');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'takes only the outline out of an answer',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting('Agenda by Lucia:\n- Billing');
      const { ai } = script([
        'Here is the outline:\n\n```markdown\nAgenda by Lucia:\n- Billing\n  - moves\n```\nI added a point.',
        'Sure!\n\nAgenda by Lucia:\n- Billing\n  - moves later\n\nNothing else changed.',
      ]);
      yield* meeting.say('Billing moves.');
      yield* meeting.summarize(ai);
      expect(meeting.content()).toBe('Agenda by Lucia:\n- Billing\n  - moves');
      yield* meeting.say('Later.');
      yield* meeting.summarize(ai);
      expect(meeting.content()).toBe('Agenda by Lucia:\n- Billing\n  - moves later');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'does not replace an outline with an answer that holds none',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting('- Agenda');
      const { ai } = script(['', 'There is nothing to add.']);
      yield* meeting.say('Hm.');
      expect(yield* Effect.flip(meeting.summarize(ai))).toBeInstanceOf(SummaryError);
      expect(meeting.content()).toBe('- Agenda');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'sends the lines that gave no outline with the next ones',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(['-', '- Billing']);
      yield* meeting.say('Morning, everyone.');
      yield* meeting.summarize(ai);
      expect(meeting.content()).toBe('');

      yield* meeting.say('Billing first.');
      expect(yield* meeting.summarize(ai)).toMatchObject({ summarized: 1 });
      expect(requests[1]).toEqual([['user', '"Astrid Holm": "Morning, everyone."\n"Astrid Holm": "Billing first."']]);
      expect(meeting.content()).toBe('- Billing');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'does not bring back the notes a person cleared, though the next answer held none',
    Effect.fnUntraced(function* () {
      const meeting = yield* makeMeeting();
      const { ai, requests } = script(['- Billing', '-', '- Cache']);
      yield* meeting.say('Billing first.');
      yield* meeting.summarize(ai);
      yield* meeting.edit('');
      yield* meeting.say('Hm.');
      yield* meeting.summarize(ai);
      expect(meeting.content()).toBe('');

      yield* meeting.say('Then the cache.');
      yield* meeting.summarize(ai);
      expect(requests[2]).toEqual([['user', '"Astrid Holm": "Hm."\n"Astrid Holm": "Then the cache."']]);
      expect(meeting.content()).toBe('- Cache');
    }, Effect.provide(TestLayer)),
  );

  it.effect(
    'starts over for an outline that another one of the same transcript has snapshots of',
    Effect.fnUntraced(function* () {
      const first = yield* makeMeeting();
      yield* first.say('Billing first.');
      yield* first.summarize(script(['- Billing']).ai);

      const second = yield* makeMeeting('', first.feed);
      const { ai, requests } = script(['- Billing, again']);
      expect(yield* second.summarize(ai)).toMatchObject({ summarized: 1 });
      expect(requests[0]).toHaveLength(1);
      expect(second.content()).toBe('- Billing, again');
      expect(first.content()).toBe('- Billing');
    }, Effect.provide(TestLayer)),
  );
});

const FAILURE = new AiError.AiError({
  module: 'test',
  method: 'generateText',
  reason: new AiError.UnknownError({ description: 'boom' }),
});

/** A model that gives `answers` in turn, and what it was asked: the system text, and the other messages by role. */
const script = (
  answers: readonly (string | AiError.AiError)[],
  { gate }: { readonly gate?: (index: number) => Promise<unknown> } = {},
) => {
  const systems: string[] = [];
  const requests: (readonly [role: string, text: string])[][] = [];
  const ai = ScriptedLanguageModel.scriptedAiService(({ system, prompt }, index) => {
    systems.push(system);
    requests.push(
      prompt.content.flatMap((message) =>
        message.role === 'user' || message.role === 'assistant'
          ? [[message.role, message.content.map((part) => (part.type === 'text' ? part.text : '')).join('')] as const]
          : [],
      ),
    );
    const answer = answers[index];
    if (answer === undefined) {
      throw new Error(`no answer for request ${index}`);
    }
    return typeof answer === 'string'
      ? { parts: [ScriptedLanguageModel.text(answer)], gate: async () => void (await gate?.(index)) }
      : { fail: answer };
  });
  return { ai, systems, requests };
};

/** A meeting whose transcript a routine with its own position summarizes. */
const makeMeeting = Effect.fnUntraced(function* (initial = '', transcript?: Feed.Feed) {
  const outline = yield* Database.add(Outline.make({ content: initial }));
  const text = yield* Database.load(outline.content);
  const feed = transcript ?? (yield* Database.add(Feed.make()));
  const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(outline) }));
  yield* Database.flush({ indexes: true });
  const open = TranscriptFeed.open({ feed: Ref.make(feed), cursor: Ref.make(cursor) });
  /** Returns the ids of what was said. */
  const sayAs = Effect.fnUntraced(function* (speaker: Transcript.Speaker, ...lines: string[]) {
    const said = lines.map((text) => ({
      _tag: 'utterance' as const,
      id: EntityId.random(),
      final: true,
      text,
      start: 0,
      speaker,
    }));
    yield* Feed.append(feed, said.map(Transcript.makeEntry));
    yield* Database.flush({ indexes: true });
    return said.map(({ id }) => id);
  });
  const say = (...lines: string[]) => sayAs({ id: 'astrid', actor: { name: 'Astrid Holm' } }, ...lines);

  return {
    feed,
    cursor,
    outline,
    entries: () => Effect.map(open, (reading) => reading.entries),
    content: () => text.content,
    snapshots: () =>
      Effect.map(open, (reading) =>
        reading.entries.flatMap(({ content }) => (content._tag === 'outline' ? [content] : [])),
      ),
    say,
    sayAs,
    edit: (content: string) =>
      Effect.sync(() =>
        Obj.update(text, (text) => {
          text.content = content;
        }),
      ),
    summarize: Effect.fnUntraced(function* (ai: ReturnType<typeof script>['ai']) {
      const reading = yield* open;
      const workspace = yield* Workspace.load();
      const result = yield* TranscriptFeed.lines(reading).pipe(
        rewrite({ transcript: reading, workspace, outline }),
        Pipeline.run(),
        TranscriptFeed.commit(reading),
        Effect.provide(ai),
      );
      yield* Database.flush({ indexes: true });
      return result;
    }),
  };
});
