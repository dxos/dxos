//
// Copyright 2026 DXOS.org
//

import { describe, it } from '@effect/vitest';
import * as AiError from 'effect/ai/AiError';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import { expect } from 'vitest';

import { ScriptedLanguageModel } from '@dxos/ai/testing';
import { Database, Feed, Obj, Ref } from '@dxos/echo';
import { TestDatabaseLayer } from '@dxos/echo-client/testing';
import { Fact, MemoryQuery, MemoryService } from '@dxos/echo-memory';
import { MemorySqlite } from '@dxos/echo-memory-sqlite';
import { invariant } from '@dxos/invariant';
import { messageSource } from '@dxos/pipeline-email';
import { type Actor, Channel, Message, Organization, Person } from '@dxos/types';

import { type AnalyzeOptions, analyze, forgetDeleted } from './analyze.ts';
import * as Profile from './Profile.ts';
import { ScriptedExtractor } from './testing/index.ts';

const AT = Date.parse('2026-06-01T10:00:00.000Z');
const at = (minutes: number) => new Date(AT + minutes * 60_000).toISOString();

const say = (
  minutes: number,
  text: string,
  sender: Actor.Actor = { name: 'Alice' },
  props: { threadId?: string } = {},
) => Message.make({ created: at(minutes), sender, blocks: [{ _tag: 'text', text }], ...props });

/** A channel and its feed, a memory, and a model that records what it is asked; `fail` decides its failures. */
const setup = Effect.fnUntraced(function* (
  messages: Message.Message[],
  fail?: (text: string) => AiError.AiError | undefined,
) {
  const channel = yield* Database.add(Channel.make({ name: 'general' }));
  const feed = Channel.getFeed(channel);
  invariant(feed);
  yield* Feed.append(feed, messages);
  const requests: string[] = [];
  const systems: string[] = [];
  const respond = ScriptedExtractor.make();
  const model = ScriptedLanguageModel.scriptedAiService((request) => {
    const error = fail?.(request.text);
    if (error) {
      return { fail: error };
    }
    requests.push(request.text);
    systems.push(request.system);
    return respond(request);
  });
  const memory = yield* MemoryService.MemoryService;
  const objects = (query: MemoryQuery.FactQuery = {}) =>
    memory
      .query(MemoryQuery.facts(query))
      .pipe(Effect.map((facts) => facts.map(({ assertion }) => termText(assertion.object)).sort()));
  return {
    channel,
    feed,
    requests,
    systems,
    memory,
    objects,
    run: (options: Partial<AnalyzeOptions> = {}) =>
      analyze({ subject: channel, feed }, { profile: Profile.chat, ...options }).pipe(Effect.provide(model)),
  };
});

const termText = (term: Fact.Term) => (term.kind === 'entity' ? (term.label ?? term.entity) : term.literal);

const legacyFact = (source: string) =>
  Fact.make({
    id: 'legacy',
    assertion: {
      subject: { kind: 'entity', entity: 'alice' },
      predicate: 'owns',
      object: { kind: 'entity', entity: 'old', label: 'old' },
    },
    factuality: { value: 'CT+', polarity: '+' },
    attribution: { source, generatedAtTime: at(0) },
    recordedAt: at(0),
    extractor: { id: 'test', model: 'none', version: '1' },
    sourceHash: 'x',
  });

const failure = (reason: AiError.AiErrorReason) =>
  new AiError.AiError({ module: 'test', method: 'generateText', reason });

const TestLayer = () =>
  Layer.mergeAll(
    TestDatabaseLayer({
      types: [Channel.Channel, Feed.Feed, Message.Message, Organization.Organization, Person.Person],
    }),
    MemorySqlite.layerMemory,
  );

const test = <E>(name: string, body: () => Effect.Effect<void, E, Database.Service | MemoryService.MemoryService>) =>
  it.live(name, () => Effect.suspend(body).pipe(Effect.provide(TestLayer())));

describe('analyze', () => {
  test('reads new messages once, each fact under its message, speaker and conversation', () =>
    Effect.gen(function* () {
      const { channel, run, requests, memory, objects } = yield* setup([
        say(0, 'I work on the indexer.'),
        say(1, 'Omar owns the parser.', { name: 'Bob' }),
      ]);
      expect(yield* run()).toEqual({ read: 2, facts: 2, forgotten: 0 });
      expect(requests).toHaveLength(1);
      expect(
        yield* objects({ conversation: Fact.SourceUri.make(Obj.getURI(channel, { prefer: 'absolute' })) }),
      ).toEqual(['the indexer', 'the parser']);
      const facts = yield* memory.query(MemoryQuery.facts());
      expect(new Set(facts.map(({ attribution }) => attribution.source)).size).toBe(2);
      expect(facts.map(({ attribution }) => attribution.agent).sort()).toEqual(['alice', 'bob']);

      expect(yield* run()).toEqual({ read: 0, facts: 0, forgotten: 0 });
      expect(requests).toHaveLength(1);
    }));

  test('an edit replaces what the message said; one that leaves nothing, and a deletion, are forgotten', () =>
    Effect.gen(function* () {
      const messages = [say(0, 'I work on the indexer.'), say(1, 'I own the parser.'), say(2, 'I need a review.')];
      const { feed, run, objects } = yield* setup(messages);
      yield* run();
      Message.setText(messages[0], 'I work on the mailer.');
      Message.setText(messages[1], '');
      yield* Database.flush();
      yield* Feed.remove(feed, [messages[2]]);

      expect(yield* run()).toEqual({ read: 1, facts: 1, forgotten: 2 });
      expect(yield* objects()).toEqual(['the mailer']);
      expect(yield* run()).toEqual({ read: 0, facts: 0, forgotten: 0 });
    }));

  test("a deleted message's facts can be forgotten without a run, and only those", () =>
    Effect.gen(function* () {
      const messages = [say(0, 'I work on the indexer.'), say(1, 'I own the parser.')];
      const { feed, run, objects, memory, requests } = yield* setup(messages);
      yield* run();
      yield* memory.put([legacyFact('elsewhere')]);
      expect(yield* forgetDeleted()).toBe(0);
      yield* Feed.remove(feed, [messages[1]]);
      expect(yield* forgetDeleted()).toBe(1);
      expect((yield* objects()).toSorted()).toEqual(['old', 'the indexer']);
      expect(requests).toHaveLength(1);
    }));

  test("facts kept under an email's former key stay while another copy of the email is there", () =>
    Effect.gen(function* () {
      const copies = [say(0, 'I own the parser.'), say(0, 'I own the parser.')];
      const { feed, objects, memory } = yield* setup(copies);
      yield* memory.put([legacyFact(messageSource(copies[0]))]);
      // The index counts no message as deleted that it first sees together with its deletion.
      yield* Database.flush();
      yield* Feed.remove(feed, [copies[0]]);
      expect(yield* forgetDeleted()).toBe(0);
      expect(yield* objects()).toEqual(['old']);
      yield* Feed.remove(feed, [copies[1]]);
      expect(yield* forgetDeleted()).toBe(1);
      expect(yield* objects()).toEqual([]);
    }));

  test("a message that only shares an email's former key does not keep its facts", () =>
    Effect.gen(function* () {
      const messages = [say(0, 'I own the parser.'), say(0, 'I own the mailer.')];
      const { feed, objects, memory } = yield* setup(messages);
      yield* memory.put([legacyFact(messageSource(messages[0]))]);
      // The index counts no message as deleted that it first sees together with its deletion.
      yield* Database.flush();
      yield* Feed.remove(feed, [messages[0]]);
      expect(yield* forgetDeleted()).toBe(1);
      expect(yield* objects()).toEqual([]);
    }));

  test('an edit that no longer states a fact leaves none', () =>
    Effect.gen(function* () {
      const message = say(0, 'I work on the indexer.');
      const { run, objects } = yield* setup([message]);
      yield* run();
      Message.setText(message, 'Never mind.');
      yield* Database.flush();
      expect(yield* run()).toMatchObject({ read: 1, facts: 0 });
      expect(yield* objects()).toEqual([]);
    }));

  test('a reply is read with what it answers, and only its own facts are stored again', () =>
    Effect.gen(function* () {
      const { feed, run, requests, objects } = yield* setup([say(0, 'I work on the indexer.')]);
      yield* run();
      yield* Feed.append(feed, [say(1, "Yes, let's do that. I own the parser.", { name: 'Bob' })]);
      expect(yield* run()).toMatchObject({ read: 1, facts: 1 });
      expect(requests[1]).toContain('Alice: I work on the indexer.');
      expect(yield* objects()).toEqual(['the indexer', 'the parser']);
    }));

  test('reactions and tool output are skipped; an assistant is context only', () =>
    Effect.gen(function* () {
      const first = say(0, 'I work on the indexer.');
      const { run, requests, objects } = yield* setup([
        first,
        Message.makeReaction({ sender: { name: 'Bob' }, message: first.id, emoji: '👍' }),
        say(1, 'Kai owns the answer.', { role: 'assistant', name: 'Kai' }),
        say(2, 'Kai owns the tool.', { role: 'tool' }),
      ]);
      expect(yield* run()).toMatchObject({ read: 1, facts: 1 });
      expect(requests).toHaveLength(1);
      expect(yield* objects()).toEqual(['the indexer']);
    }));

  test('messages from before the start are never read, even as context or when edited', () =>
    Effect.gen(function* () {
      const old = say(0, 'I work on the indexer.');
      const { run, requests, objects } = yield* setup([old, say(5, 'I own the parser.')]);
      yield* run({ since: at(3) });
      Message.setText(old, 'I work on the mailer.');
      yield* Database.flush();
      yield* run({ since: at(3) });
      expect(yield* objects()).toEqual(['the parser']);
      expect(requests.join()).not.toContain('I work on');
    }));

  test('an edit to a message read before reading was turned off and on again is forgotten, not read', () =>
    Effect.gen(function* () {
      const [edited, emptied, kept] = [
        say(0, 'I work on the indexer.'),
        say(1, 'I own the parser.'),
        say(2, 'I own the mailer.'),
      ];
      const { run, requests, objects } = yield* setup([edited, emptied, kept]);
      yield* run();
      Message.setText(edited, 'I work on the secret.');
      Message.setText(emptied, '');
      yield* Database.flush();
      expect(yield* run({ since: at(5) })).toEqual({ read: 0, facts: 0, forgotten: 2 });
      expect(yield* objects()).toEqual(['the mailer']);
      expect(requests.join()).not.toContain('secret');
      expect(yield* run({ since: at(5) })).toEqual({ read: 0, facts: 0, forgotten: 0 });
    }));

  test("a reply to an assistant is read with the assistant's answer, also in the first batch", () =>
    Effect.gen(function* () {
      const { run, requests } = yield* setup([
        say(0, 'I own the question.'),
        say(1, 'Build the parser.', { role: 'assistant', name: 'Kai' }),
        say(2, 'I own that.', { name: 'Bob' }),
      ]);
      expect(yield* run()).toMatchObject({ read: 2 });
      expect(requests.find((text) => text.includes('I own that.'))).toContain('Kai: Build the parser.');
    }));

  test('an edit before the start is forgotten however many messages followed it', () =>
    Effect.gen(function* () {
      const old = say(0, 'I work on the indexer.');
      const { feed, run, objects } = yield* setup([old]);
      yield* run();
      Message.setText(old, 'I work on the secret.');
      yield* Database.flush();
      yield* Feed.append(feed, [say(1, 'I own the first.'), say(2, 'I own the second.'), say(3, 'I own the third.')]);
      expect(yield* run({ since: at(5), lookback: 1 })).toEqual({ read: 0, facts: 0, forgotten: 1 });
      expect(yield* objects()).toEqual([]);
    }));

  test('an outage does not keep the facts of a deleted message', () =>
    Effect.gen(function* () {
      let down = false;
      const gone = say(0, 'I own the parser.');
      const { feed, run, objects } = yield* setup([gone], () =>
        down ? failure(new AiError.RateLimitError({})) : undefined,
      );
      yield* run();
      down = true;
      yield* Feed.remove(feed, [gone]);
      yield* Feed.append(feed, [say(1, 'I own the mailer.')]);
      expect((yield* Effect.exit(run()))._tag).toBe('Failure');
      expect(yield* objects()).toEqual([]);
    }));

  test('two runs at once store each fact once', () =>
    Effect.gen(function* () {
      const { run, objects } = yield* setup([say(0, 'I own the parser.'), say(1, 'I own the mailer.')]);
      yield* Effect.all([run(), run()], { concurrency: 'unbounded' });
      expect(yield* objects()).toEqual(['the mailer', 'the parser']);
    }));

  test('looks back past a window with anything unread, and stops at one already read', () =>
    Effect.gen(function* () {
      const messages = [say(0, 'I own the first.'), say(1, 'I own the second.'), say(2, 'I own the third.')];
      const { feed, run, objects } = yield* setup(messages);
      expect(yield* run({ lookback: 1 })).toMatchObject({ read: 3 });
      yield* Feed.append(feed, [say(3, 'I own the fourth.'), say(4, 'I own the fifth.')]);
      expect(yield* run({ lookback: 1 })).toMatchObject({ read: 2 });
      expect(yield* objects()).toHaveLength(5);
    }));

  test('an edited message counts as new however far back it was sent', () =>
    Effect.gen(function* () {
      const old = say(0, 'I own the first.');
      const { run, objects } = yield* setup([old, say(1, 'I own the second.'), say(2, 'I own the third.')]);
      yield* run();
      Message.setText(old, 'I own the fourth.');
      yield* Database.flush();
      expect(yield* run({ lookback: 1 })).toMatchObject({ read: 1 });
      expect(yield* objects()).toEqual(['the fourth', 'the second', 'the third']);
    }));

  test('a message the model cannot read holds back only itself, until it is edited', () =>
    Effect.gen(function* () {
      const bad = say(1, 'I own the poison.');
      const { run, objects } = yield* setup([say(0, 'I own the parser.'), bad, say(2, 'I own the mailer.')], (text) =>
        text.split('New input:').at(-1)?.includes('poison')
          ? failure(new AiError.ContentPolicyError({ description: 'refused' }))
          : undefined,
      );
      const total = (yield* run({ onProgress: () => {} })).read;
      expect(total).toBe(2);
      expect(yield* objects()).toEqual(['the mailer', 'the parser']);
      const totals: number[] = [];
      for (let index = 0; index < 3; index++) {
        yield* run({ onProgress: ({ read, total }) => read === 0 && totals.push(total) });
      }
      // Tried on the second and third run, then skipped.
      expect(new Set(totals.slice(0, 2))).toEqual(new Set([1]));
      expect(totals.at(-1)).toBe(0);
      Message.setText(bad, 'I own the cure.');
      yield* Database.flush();
      yield* run();
      expect(yield* objects()).toEqual(['the cure', 'the mailer', 'the parser']);
    }));

  test('an outage fails the run and counts against no message', () =>
    Effect.gen(function* () {
      let down = true;
      const { run, objects } = yield* setup([say(0, 'I own the parser.')], () =>
        down ? failure(new AiError.RateLimitError({})) : undefined,
      );
      for (let index = 0; index < 4; index++) {
        expect((yield* Effect.exit(run()))._tag).toBe('Failure');
      }
      down = false;
      yield* run();
      expect(yield* objects()).toEqual(['the parser']);
    }));

  test('a request the service rejects for every message, as with a wrong model, skips none of them', () =>
    Effect.gen(function* () {
      let misconfigured = true;
      const { run, objects } = yield* setup([say(0, 'I own the parser.'), say(1, 'I own the mailer.')], () =>
        misconfigured ? failure(new AiError.InvalidRequestError({ description: 'no such model' })) : undefined,
      );
      for (let index = 0; index < 4; index++) {
        expect((yield* Effect.exit(run()))._tag).toBe('Failure');
      }
      misconfigured = false;
      yield* run();
      expect(yield* objects()).toEqual(['the mailer', 'the parser']);
    }));

  test('a request the service rejects for one message counts against that message', () =>
    Effect.gen(function* () {
      const { run } = yield* setup([say(0, 'I own the parser.'), say(1, 'I own the poison.')], (text) =>
        text.split('New input:').at(-1)?.includes('poison')
          ? failure(new AiError.InvalidRequestError({ description: 'too long' }))
          : undefined,
      );
      expect(yield* run()).toMatchObject({ read: 1 });
    }));

  test('a sender is one person by contact, email or name, and stays a name when two people share it', () =>
    Effect.gen(function* () {
      const ada = yield* Database.add(
        Obj.make(Person.Person, { fullName: 'Ada Lovelace', emails: [{ value: 'ada@example.com' }] }),
      );
      for (let index = 0; index < 2; index++) {
        yield* Database.add(Obj.make(Person.Person, { fullName: 'Sam Lee' }));
      }
      const { run, memory } = yield* setup([
        say(0, 'I own the first.', { contact: Ref.make(ada) }),
        say(1, 'I own the second.', { email: 'Ada@example.com' }),
        say(2, 'I own the third.', { name: 'ada lovelace' }),
        say(3, 'I own the fourth.', { name: 'Sam Lee' }),
      ]);
      yield* run();
      const agents = new Map(
        (yield* memory.query(MemoryQuery.facts())).map(({ assertion, attribution }) => [
          termText(assertion.object),
          attribution.agent,
        ]),
      );
      const uri = Obj.getURI(ada);
      expect(['the first', 'the second', 'the third'].map((key) => agents.get(key))).toEqual([uri, uri, uri]);
      expect(agents.get('the fourth')).toBe('sam-lee');
    }));

  test('a fact about a person or organization of the space is stored under its object, with its type', () =>
    Effect.gen(function* () {
      const priya = yield* Database.add(
        Obj.make(Person.Person, { fullName: 'Priya Raman', preferredName: 'Priya', identities: [{ value: 'x:1' }] }),
      );
      const okapi = yield* Database.add(Obj.make(Organization.Organization, { name: 'Okapi' }));
      yield* Database.add(Obj.make(Organization.Organization, { name: 'Northpine' }));
      for (let index = 0; index < 2; index++) {
        yield* Database.add(Obj.make(Person.Person, { fullName: 'Sam' }));
      }
      const { run, memory, systems } = yield* setup([
        say(0, 'Priya Raman moved to Okapi.'),
        say(1, 'Okapi needs the export.', { name: 'Bob' }),
        say(2, 'Sam owns the parser.', { name: 'Bob' }),
        say(3, 'I own the mailer.', { name: 'Priya Raman' }),
      ]);
      yield* run();
      const terms = new Map(
        (yield* memory.query(MemoryQuery.facts())).map(({ assertion: { subject, object } }) => [
          termText(object),
          { subject, object },
        ]),
      );
      const person = { kind: 'entity', entity: Obj.getURI(priya), label: 'Priya', type: 'person' };
      const org = { kind: 'entity', entity: Obj.getURI(okapi), label: 'Okapi', type: 'org' };
      expect(terms.get('Okapi')).toEqual({ subject: person, object: org });
      expect(terms.get('the export')?.subject).toEqual(org);
      expect(terms.get('the mailer')?.subject).toEqual(person);
      // Two people share the name, so it is neither of them.
      const sam = terms.get('the parser')?.subject;
      expect(sam?.kind === 'entity' && sam.entity.startsWith('echo:')).toBe(false);
      // Only what the messages name is sent to the model.
      expect(systems.join()).toContain('- Okapi (org)');
      expect(systems.join()).not.toContain('Northpine');
    }));

  test("a member's own facts are not stored under another member of the same name", () =>
    Effect.gen(function* () {
      const other = 'did:halo:other';
      yield* Database.add(Obj.make(Person.Person, { fullName: 'Alice', identities: [{ value: other }] }));
      const { run, memory } = yield* setup([
        say(0, 'I own the parser.', { name: 'Alice', identityDid: 'did:halo:speaker' }),
        say(1, 'I own the mailer.', { name: 'Alice', identityDid: other }),
      ]);
      yield* run({ batchSize: 1 });
      const facts = yield* memory.query(MemoryQuery.facts());
      const find = (object: string) => facts.find(({ assertion }) => termText(assertion.object) === object);
      expect(find('the parser')?.attribution.agent).toBe('did:halo:speaker');
      expect(find('the parser')?.assertion.subject).not.toMatchObject({ entity: other });
    }));

  test("nor when the member's contact has another name, which the message also mentions", () =>
    Effect.gen(function* () {
      const [speaker, other] = ['did:halo:speaker', 'did:halo:other'];
      yield* Database.add(Obj.make(Person.Person, { fullName: 'Alicia', identities: [{ value: speaker }] }));
      yield* Database.add(Obj.make(Person.Person, { fullName: 'Alice', identities: [{ value: other }] }));
      const { run, memory } = yield* setup([
        say(0, 'I own the parser. Alicia owns the mailer.', { name: 'Alice', identityDid: speaker }),
      ]);
      yield* run();
      const facts = yield* memory.query(MemoryQuery.facts());
      const subjectOf = (object: string) =>
        facts.find(({ assertion }) => termText(assertion.object) === object)?.assertion.subject;
      expect(subjectOf('the parser')).toMatchObject({ kind: 'entity' });
      expect(subjectOf('the parser')).not.toMatchObject({ entity: other });
      expect(subjectOf('the mailer')).toMatchObject({ entity: speaker });
    }));

  test('a person with a blank preferred name is known by their full name', () =>
    Effect.gen(function* () {
      const priya = yield* Database.add(Obj.make(Person.Person, { fullName: 'Priya Raman', preferredName: '' }));
      const { run, memory } = yield* setup([say(0, 'Priya Raman owns the parser.', { name: 'Bob' })]);
      yield* run();
      const [fact] = yield* memory.query(MemoryQuery.facts());
      expect(fact.assertion.subject).toMatchObject({ entity: Obj.getURI(priya), label: 'Priya Raman' });
    }));

  test('email: each thread is a conversation, quoted history is not read, and facts under the old id go', () =>
    Effect.gen(function* () {
      const first = Message.make({
        created: at(0),
        sender: { name: 'Alice' },
        threadId: 'launch',
        blocks: [{ _tag: 'text', text: 'I own the launch.' }],
        properties: { messageId: '<m1@example.com>' },
      });
      const reply = 'I own the budget.\n\nOn Mon, Jun 1, 2026, Alice wrote:\n> I own the launch.';
      const { channel, run, memory, objects } = yield* setup([
        first,
        say(1, reply, { name: 'Bob' }, { threadId: 'launch' }),
        say(2, 'I own the picnic.', { name: 'Cy' }, { threadId: 'picnic' }),
      ]);
      yield* memory.put([legacyFact('<m1@example.com>')]);
      expect(yield* run({ profile: Profile.email })).toMatchObject({ read: 3, facts: 3 });
      expect(yield* objects()).toEqual(['the budget', 'the launch', 'the picnic']);
      const thread = Fact.SourceUri.make(Profile.email.conversation(channel, first));
      expect(yield* objects({ conversation: thread })).toEqual(['the budget', 'the launch']);
    }));

  test('email: facts under the old id stay until the message is read, or given up on', () =>
    Effect.gen(function* () {
      const { run, memory, objects } = yield* setup(
        [
          Message.make({
            created: at(0),
            sender: { name: 'Alice' },
            blocks: [{ _tag: 'text', text: 'I own the poison.' }],
            properties: { messageId: '<m1@example.com>' },
          }),
        ],
        () => failure(new AiError.ContentPolicyError({ description: 'refused' })),
      );
      yield* memory.put([legacyFact('<m1@example.com>')]);
      for (const expected of [['old'], ['old'], []]) {
        yield* run({ profile: Profile.email });
        expect(yield* objects()).toEqual(expected);
      }
    }));

  test('email: facts under the old id go with a message that was emptied or deleted', () =>
    Effect.gen(function* () {
      const email = (index: number, text: string) =>
        Message.make({
          created: at(index),
          sender: { name: 'Alice' },
          blocks: [{ _tag: 'text', text }],
          properties: { messageId: `<m${index}@example.com>` },
        });
      const second = email(2, 'I own the launch.');
      const { feed, run, memory, objects } = yield* setup([email(1, ''), second]);
      yield* memory.put([legacyFact('<m1@example.com>')]);
      expect(yield* run({ profile: Profile.email })).toMatchObject({ read: 1, forgotten: 1 });
      expect(yield* objects()).toEqual(['the launch']);

      yield* memory.put([legacyFact('<m2@example.com>')]);
      yield* Feed.remove(feed, [second]);
      expect(yield* run({ profile: Profile.email })).toMatchObject({ read: 0, forgotten: 2 });
      expect(yield* objects()).toEqual([]);
    }));
});

describe('email text', () => {
  const html =
    '<div dir="ltr"><p>I own the budget.</p></div><div class="gmail_quote"><div class="gmail_attr">On Mon, Jun 1, 2026, Alice &lt;a@b.c&gt; wrote:<br></div><blockquote class="gmail_quote"><p>I will resign on Friday.</p></blockquote></div>';
  const plain = 'I own the budget.\r\n\r\nOn Mon, Jun 1, 2026, Alice <a@b.c> wrote:\r\n\r\n> I will resign on Friday.';
  const make = (...blocks: { text: string; mimeType?: string }[]) =>
    Message.make({
      created: at(0),
      sender: { name: 'Bob' },
      blocks: blocks.map((block) => ({ _tag: 'text' as const, ...block })),
    });

  it('is one body without its markup or the message it quotes', () => {
    expect(
      Profile.email.text(make({ text: html, mimeType: 'text/html' }, { text: plain, mimeType: 'text/plain' })),
    ).toBe('I own the budget.');
    expect(Profile.email.text(make({ text: html, mimeType: 'text/html' }))).toBe('I own the budget.');
  });

  it('leaves out what Outlook and other languages quote', () => {
    const outlook = 'Yes.\n\nFrom: Alice <a@b.c>\nSent: Monday, June 1, 2026 10:00\nTo: Bob\nSubject: Plan\n\nOld text';
    expect(Profile.stripQuoted(outlook)).toBe('Yes.');
    expect(Profile.stripQuoted(outlook.replace(/^(From|Sent|To|Subject):/gm, '**$1:**'))).toBe('Yes.');
    expect(Profile.stripQuoted('Yes.\n\nVon: Alice\nGesendet: Montag\nAn: Bob\nBetreff: Plan\n\nOld')).toBe('Yes.');
    for (const attribution of [
      'Le lun. 1 juin 2026 à 10:00, Alice <a@b.c> a écrit :',
      'Am Mo., 1. Juni 2026 um 10:00 Uhr schrieb Alice <a@b.c>:',
      'El lun, 1 jun 2026 a las 10:00, Alice (<a@b.c>) escribió:',
      'Il giorno lun 1 giu 2026 alle ore 10:00 Alice ha scritto:',
      'Em seg., 1 de jun. de 2026, Alice escreveu:',
      'Op ma 1 jun 2026 om 10:00 schreef Alice <a@b.c>:',
    ]) {
      expect(Profile.stripQuoted(`Yes.\n\n${attribution}\n\nOld text`)).toBe('Yes.');
    }
    expect(Profile.stripQuoted('From: the team\nWe ship Monday.')).toBe('From: the team\nWe ship Monday.');
  });
});

describe('stripQuoted', () => {
  it('keeps a reply above or below its quote and drops the signature', () => {
    expect(Profile.stripQuoted('Yes.\n\nOn Mon, Jun 1, Al <a@b.c>\nwrote:\n\nOld text')).toBe('Yes.');
    expect(Profile.stripQuoted('On Mon, Jun 1, Al wrote:\n> Old text\n\nYes, below.')).toBe('Yes, below.');
    expect(Profile.stripQuoted('On Mon, Jun 1, Al wrote:\n > Old text\n\t> More\n\nYes, below.')).toBe('Yes, below.');
    expect(Profile.stripQuoted('Yes.\n-----Original Message-----\nOld')).toBe('Yes.');
    expect(Profile.stripQuoted('Yes.\n-- \nAlice\nCEO')).toBe('Yes.');
    expect(Profile.stripQuoted('On Monday we ship.\nI wrote: it down.')).toBe('On Monday we ship.\nI wrote: it down.');
  });
});
