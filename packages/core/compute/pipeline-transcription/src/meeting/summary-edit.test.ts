//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { TestDatabaseLayer } from '@dxos/compute-runtime/testing';
import { Database, Text as EchoText, Feed, Obj, Ref } from '@dxos/echo';
import { getObjectCore, getTextInAnchorRange, toCursorRange } from '@dxos/echo-client';
import { EntityId } from '@dxos/keys';
import { Cursor } from '@dxos/link';
import { Pipeline } from '@dxos/pipeline';
import { Text } from '@dxos/schema';
import { Organization, Outline, Person, Transcript } from '@dxos/types';

import { SummaryError } from './errors.ts';
import * as SummaryStage from './SummaryStage.ts';
import * as TranscriptFeed from './TranscriptFeed.ts';
import * as Workspace from './Workspace.ts';

const TYPES = [
  Cursor.Cursor,
  Feed.Feed,
  Organization.Organization,
  Outline.Outline,
  Person.Person,
  Text.Text,
  ...TranscriptFeed.types,
];

const database = TestDatabaseLayer({ types: TYPES });

const OUTLINE = [
  '- Billing',
  '  - Starts 2 November',
  '  - Storage is counted twice',
  '- Decisions',
  '  - Bill after the fix',
  '- Action items',
  '  - [ ] Omar: check the fix',
].join('\n');

type Edit = { readonly oldString: string; readonly newString: string };

const call = (...edits: readonly Edit[]): ScriptedLanguageModel.ScriptedTurn => ({
  parts: [ScriptedLanguageModel.toolCall('edit_outline', { edits })],
});

const nothing: ScriptedLanguageModel.ScriptedTurn = { parts: [ScriptedLanguageModel.text('ok')] };

const failure: ScriptedLanguageModel.ScriptedTurn = {
  fail: new AiError.AiError({
    module: 'test',
    method: 'generateText',
    reason: new AiError.UnknownError({ description: 'model down' }),
  }),
};

/** An outline, and a run of the stage over lines as they are said, answered by `turns` in order. */
const seed = Effect.fnUntraced(function* (content: string, turns: readonly ScriptedLanguageModel.ScriptedTurn[]) {
  const omar = yield* Database.add(Obj.make(Person.Person, { fullName: 'Omar Haddad' }));
  const okapi = yield* Database.add(Obj.make(Organization.Organization, { name: 'Okapi Payments' }));
  const outline = yield* Database.add(Outline.make({ content }));
  const document = yield* Database.load(outline.content);
  const feed = yield* Database.add(Feed.make());
  const cursor = yield* Database.add(Cursor.makeFeed({ source: Ref.make(feed), target: Ref.make(feed) }));

  const requests: { system: string; user: string; results: string }[] = [];
  const ai = ScriptedLanguageModel.scriptedAiService((request, index) => {
    requests.push({
      system: request.system,
      user: request.text,
      results: request.prompt.content
        .flatMap((message) => (message.role === 'tool' ? message.content : []))
        .map((part) => (part.type === 'tool-result' ? String(part.result) : ''))
        .join('\n'),
    });
    return turns[index] ?? failure;
  });

  const summarize = (...lines: readonly string[]) =>
    Effect.gen(function* () {
      yield* Feed.append(
        feed,
        lines.map((text) =>
          Transcript.makeEntry({
            _tag: 'utterance',
            id: EntityId.random(),
            final: true,
            text,
            start: 0,
            speaker: { id: 'astrid', actor: { name: 'Astrid Holm' } },
          }),
        ),
      );
      yield* Database.flush({ indexes: true });
      const transcript = yield* TranscriptFeed.open({ feed: Ref.make(feed), cursor: Ref.make(cursor) });
      const workspace = yield* Workspace.load();
      return yield* TranscriptFeed.lines(transcript).pipe(
        SummaryStage.edit({ transcript, workspace, outline }),
        Pipeline.run(),
        TranscriptFeed.commit(transcript),
      );
    }).pipe(Effect.provide(ai));

  return { omar, okapi, document, cursor, requests, summarize };
});

describe('Meeting outline by edits', () => {
  it.effect(
    'sends the candidates, the outline, a few covered lines and the new ones',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document, okapi } = yield* seed('', [nothing, nothing]);
      yield* summarize(...Array.from({ length: 8 }, (_, index) => `Earlier ${index}.`));
      Obj.update(document, (document) => {
        document.content = `- Billing\n  - [Okapi](${Obj.getURI(okapi)}) asked`;
      });
      yield* summarize('The date moves.');

      expect(requests).toHaveLength(2);
      expect(requests[0].user).toContain('It is empty.');
      const { system, user } = requests[1];
      expect(system).toMatch(/c\d person "Omar Haddad"/);
      const id = /(c\d) organization "Okapi Payments"/.exec(system)?.[1];
      expect(user).toContain(`<outline>\n- Billing\n  - [Okapi](${id}) asked\n</outline>`);
      expect(user).not.toContain('Earlier 1.');
      const [covered, fresh] = user.split('New lines:');
      expect(covered).toContain('Earlier 2.');
      expect(covered).toContain('Earlier 7.');
      expect(fresh.trim()).toBe('"Astrid Holm": "The date moves."');
    }, Effect.provide(database)),
  );

  it.effect(
    'applies several edits with one request and leaves the other lines alone',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document } = yield* seed(OUTLINE, [
        call(
          { oldString: '  - Starts 2 November', newString: '  - Starts 16 November' },
          { oldString: '- [ ] Omar: check the fix', newString: '- [x] Omar: check the fix' },
          { oldString: '  - Bill after the fix\n', newString: '' },
        ),
      ]);
      const accessor = getObjectCore(document).getDocAccessor(['content']);
      const at = OUTLINE.indexOf('counted');
      const selection = toCursorRange(accessor, at, at + 'counted'.length);

      const tally = yield* summarize('The sixteenth. The fix is checked.');
      expect(tally).toMatchObject({ summarized: 1 });
      expect(requests).toHaveLength(1);
      expect(document.content).toBe(
        [
          '- Billing',
          '  - Starts 16 November',
          '  - Storage is counted twice',
          '- Decisions',
          '- Action items',
          '  - [x] Omar: check the fix',
        ].join('\n'),
      );
      expect(getTextInAnchorRange(accessor, selection)).toBe('counted');
    }, Effect.provide(database)),
  );

  it.effect(
    'writes an empty outline by adding to it',
    Effect.fnUntraced(function* () {
      const { summarize, document } = yield* seed('', [
        call(
          { oldString: '', newString: '- Billing\n  - Starts 2 November\n' },
          { oldString: '', newString: '\n- Cache' },
        ),
      ]);
      yield* summarize('Billing starts on the second. Then the cache.');
      expect(document.content).toBe('- Billing\n  - Starts 2 November\n- Cache');
    }, Effect.provide(database)),
  );

  it.effect(
    'adds under a heading that is there, and keeps the closing lists last',
    Effect.fnUntraced(function* () {
      const { summarize, document } = yield* seed(OUTLINE, [
        call(
          { oldString: '', newString: '- Cache\n  - Nine teams' },
          { oldString: '', newString: '- Decisions\n  - Announce separately\n  - Bill after the fix' },
          { oldString: '', newString: '- Billing\n  - Okapi pays less' },
        ),
      ]);
      yield* summarize('A lot.');
      expect(document.content).toBe(
        [
          '- Billing',
          '  - Starts 2 November',
          '  - Storage is counted twice',
          '  - Okapi pays less',
          '- Cache',
          '  - Nine teams',
          '- Decisions',
          '  - Bill after the fix',
          '  - Announce separately',
          '- Action items',
          '  - [ ] Omar: check the fix',
        ].join('\n'),
      );
    }, Effect.provide(database)),
  );

  it.effect(
    'keeps each bullet on its own line, whatever part of a line an edit copies',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document } = yield* seed('- Billing\n  - Starts soon\n- Billing plan\n  - Draft', [
        call(
          // The break is copied but not written back.
          { oldString: '  - Starts soon\n', newString: '  - Starts in May' },
          // Added after the start of a line.
          { oldString: '  - Starts', newString: '  - Starts\n  - Storage' },
          // Also the start of another line.
          { oldString: '- Billing', newString: '- Usage billing' },
          { oldString: '- Draft', newString: '  - Draft\n  - Review' },
        ),
      ]);
      yield* summarize('Changes.');
      expect(requests).toHaveLength(1);
      expect(document.content).toBe(
        '- Usage billing\n  - Starts in May\n  - Storage\n- Billing plan\n  - Draft\n  - Review',
      );
    }, Effect.provide(database)),
  );

  it.effect(
    'links the names the model gives an id, and keeps the text of any other link',
    Effect.fnUntraced(function* () {
      const idOf = ({ system }: ScriptedLanguageModel.ScriptedRequest, kind: string) =>
        new RegExp(`(c\\d) ${kind}`).exec(system)?.[1];
      const { summarize, document, okapi, omar } = yield* seed('', [
        {
          parts: [
            ScriptedLanguageModel.toolCall('edit_outline', (request: ScriptedLanguageModel.ScriptedRequest) => ({
              edits: [
                { oldString: '', newString: `- [Okapi](${idOf(request, 'organization')})\n  - [Kai](c99) called` },
              ],
            })),
          ],
        },
        {
          parts: [
            ScriptedLanguageModel.toolCall('edit_outline', (request: ScriptedLanguageModel.ScriptedRequest) => {
              const heading = `- [Okapi](${idOf(request, 'organization')})`;
              return {
                edits: [{ oldString: heading, newString: `${heading}, [Omar](${idOf(request, 'person')})` }],
              };
            }),
          ],
        },
      ]);
      yield* summarize('Okapi called Kai.');
      expect(document.content).toBe(`- [Okapi](${Obj.getURI(okapi)})\n  - Kai called`);
      yield* summarize('Omar is on it.');
      expect(document.content).toBe(`- [Okapi](${Obj.getURI(okapi)}), [Omar](${Obj.getURI(omar)})\n  - Kai called`);
    }, Effect.provide(database)),
  );

  it.effect(
    'returns an edit that is not found or ambiguous with the outline as it stands, and keeps the others',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document } = yield* seed('- Billing\n  - $600\n- Cache\n  - $600', [
        call(
          { oldString: '- Cache', newString: '- Cache v2' },
          { oldString: '- $700', newString: '- $400' },
          { oldString: '- $600', newString: '- $400' },
        ),
        call({ oldString: '- Billing\n  - $600', newString: '- Billing\n  - $400' }),
      ]);
      yield* summarize('Four hundred.');
      expect(requests).toHaveLength(2);
      const { results } = requests[1];
      expect(results).toMatch(/Edit 2 .* does not have this text/);
      expect(results).toMatch(/Edit 3 .* 2 times/);
      expect(results).not.toContain('Edit 1 ');
      expect(results).toContain('- Cache v2');
      expect(document.content).toBe('- Billing\n  - $400\n- Cache v2\n  - $600');
    }, Effect.provide(database)),
  );

  it.effect(
    'returns an edit that would break the lines around it',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document } = yield* seed(OUTLINE, [
        call(
          { oldString: '  - Starts 2', newString: '  - Starts 16\n  - All accounts' },
          { oldString: '- Storage is counted twice', newString: '- Storage is counted twice\n- Fix in review' },
        ),
        nothing,
      ]);
      yield* summarize('The sixteenth.');
      expect(requests[1].results).toMatch(/Edit 1 .*ends inside a line/);
      expect(requests[1].results).toMatch(/Edit 2 .*leaves out the indentation/);
      expect(document.content).toBe(OUTLINE);
    }, Effect.provide(database)),
  );

  it.effect(
    'returns a call that does not fit the tool',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document } = yield* seed(OUTLINE, [
        { parts: [ScriptedLanguageModel.toolCall('edit_outline', { edits: 'none' })] },
        nothing,
      ]);
      yield* summarize('Hello.');
      expect(requests).toHaveLength(2);
      expect(document.content).toBe(OUTLINE);
    }, Effect.provide(database)),
  );

  it.effect(
    'fails the run and keeps its position when the edits never fit',
    Effect.fnUntraced(function* () {
      const wrong = call({ oldString: 'missing', newString: 'x' });
      const { summarize, requests, document } = yield* seed(OUTLINE, [
        ...Array.from({ length: 4 }, () => wrong),
        nothing,
      ]);
      expect(yield* Effect.flip(summarize('Hello.'))).toBeInstanceOf(SummaryError);
      expect(requests).toHaveLength(4);
      expect(document.content).toBe(OUTLINE);

      expect(yield* summarize('Bye.')).toMatchObject({ summarized: 2 });
      expect(requests[4].user).toContain('Hello.');
    }, Effect.provide(database)),
  );

  it.effect(
    'keeps the same action item of two people who share a name',
    Effect.fnUntraced(function* () {
      const add = (id: string) =>
        call({ oldString: '', newString: `- Action items\n  - [ ] [Omar](${id}): send notes` });
      const { summarize, document } = yield* seed('', [add('c1'), add('c2'), add('c2')]);
      yield* summarize('Omar Haddad sends notes.');
      yield* summarize('So does Okapi Payments.');
      yield* summarize('Again.');
      expect(document.content.match(/send notes/g)).toHaveLength(2);
    }, Effect.provide(database)),
  );

  it.effect(
    'merges the same action item when it names two people who share a name',
    Effect.fnUntraced(function* () {
      const add = call({
        oldString: '',
        newString: '- Action items\n  - [ ] [Omar](c1) and [Omar](c2): send notes',
      });
      const { summarize, document } = yield* seed('', [add, add]);
      yield* summarize('Omar Haddad and Okapi Payments send notes.');
      yield* summarize('Again.');
      expect(document.content.match(/send notes/g)).toHaveLength(1);
    }, Effect.provide(database)),
  );

  it.effect(
    'changes nothing when the model calls no tool',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document } = yield* seed(OUTLINE, [nothing]);
      expect(yield* summarize('Morning, everyone.')).toMatchObject({ summarized: 1 });
      expect(requests).toHaveLength(1);
      expect(document.content).toBe(OUTLINE);
    }, Effect.provide(database)),
  );

  it.effect(
    'keeps what a person writes while the model answers',
    Effect.fnUntraced(function* () {
      const { summarize, document } = yield* seed(OUTLINE, [
        {
          parts: [
            ScriptedLanguageModel.toolCall('edit_outline', () => {
              // The empty bullet is where they are typing.
              Obj.update(document, (document) => {
                EchoText.apply(document, 'content', [{ oldString: 'twice', newString: 'twice (see June)\n  - ' }]);
              });
              return { edits: [{ oldString: '  - Starts 2 November', newString: '  - Starts 16 November' }] };
            }),
          ],
        },
      ]);
      yield* summarize('The sixteenth.');
      expect(document.content).toBe(
        OUTLINE.replace('2 November', '16 November').replace('twice', 'twice (see June)\n  - '),
      );
    }, Effect.provide(database)),
  );

  it.effect(
    'fails the run and keeps its position when a request fails twice',
    Effect.fnUntraced(function* () {
      const { summarize, requests, document, cursor } = yield* seed(OUTLINE, [failure, failure, nothing]);
      const error = yield* Effect.flip(summarize('The sixteenth.'));
      expect(error).toBeInstanceOf(SummaryStage.SummaryError);
      expect(requests).toHaveLength(2);
      expect(document.content).toBe(OUTLINE);
      expect(cursor.max).toBeUndefined();

      expect(yield* summarize('Agreed.')).toMatchObject({ summarized: 2 });
      expect(requests[2].user.split('New lines:')[1]).toContain('The sixteenth.');
    }, Effect.provide(database)),
  );

  it.effect(
    'goes on from the request that failed, without repeating the edits before it',
    Effect.fnUntraced(function* () {
      const point = { oldString: '', newString: '- Billing\n  - Okapi pays less' };
      const { summarize, requests, document } = yield* seed('- Billing', [
        call(point, { oldString: 'missing', newString: 'x' }),
        failure,
        // A model that sends an edit again anyway does not add its point twice.
        call(point),
      ]);
      yield* summarize('Okapi pays less.');
      expect(requests).toHaveLength(3);
      expect(requests[2].results).toContain('The other edits were applied');
      expect(document.content).toBe('- Billing\n  - Okapi pays less');
    }, Effect.provide(database)),
  );
});
