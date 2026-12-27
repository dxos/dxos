//
// Copyright 2026 DXOS.org
//

import { afterEach, describe, it } from '@effect/vitest';
import * as Effect from 'effect/Effect';
import * as Exit from 'effect/Exit';
import * as Layer from 'effect/Layer';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Agent from '@dxos/compute/Agent';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Skill from '@dxos/compute/Skill';
import { Database, Feed, Filter, Obj, Ref } from '@dxos/echo';
import { Fact } from '@dxos/echo-memory';
import { TestHelpers } from '@dxos/effect/testing';
import { EntityId } from '@dxos/keys';
import * as Markdown from '@dxos/plugin-document/Markdown';
import { Text } from '@dxos/schema';
import { HasSubject, Message, Organization, Person } from '@dxos/types';

import { AgentOperationHandlerSet } from '#operations';
import { ConversationSkill, GoalsSkill, ModesSkill, RelaySkill } from '#skills';
import {
  AgentOperation,
  BrainService,
  ChatParticipant,
  Goal,
  MemoryOperation,
  Mode,
  Relay,
  TriggerOperation,
} from '#types';

import * as BrainInspection from '../brain/BrainInspection.ts';
import { TEST_MEMBERS, makeTestBrain, testSpaceLayer } from '../brain/testing.ts';

EntityId.dangerouslyDisableRandomness();

const { text } = ScriptedLanguageModel;

/** The first line of pipeline-rdf's extraction prompt, which is how the script tells extraction calls apart. */
const EXTRACTION_PROMPT = 'You extract atomic propositions';

const TRANSCRIPT = [
  '**Rich:** Kai, can you track the flaky CI investigation?',
  '**Dima:** I own the indexer. The race is in the v12 index migration.',
  '**Josiah:** I will review the fix.',
].join('\n\n');

/** Facts the model "finds"; each is returned only by a chunk whose text contains its quote. */
const FACTS = [
  { subject: 'Dima', predicate: 'owns', object: 'indexer', quote: 'I own the indexer.' },
  {
    subject: 'race',
    predicate: 'is in',
    object: 'v12 index migration',
    quote: 'The race is in the v12 index migration.',
  },
  { subject: 'Josiah', predicate: 'reviews', object: 'fix', quote: 'I will review the fix.', force: 'commissive' },
  // What the chat rules make of "we" from a line whose speaker nothing identifies.
  { subject: 'User', predicate: 'decided', object: 'ship offline mode', quote: 'We decided to ship offline mode.' },
  {
    subject: 'offline mode',
    predicate: 'depends on',
    object: 'background sync',
    quote: 'Offline mode depends on background sync.',
  },
];

/** Extraction calls made so far, so a test can tell a read that reached the model from one that did not. */
const extractions = { count: 0 };

const script: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => {
  if (!request.system.includes(EXTRACTION_PROMPT)) {
    return { parts: [text('Unexpected request.')] };
  }
  extractions.count++;
  const facts = FACTS.filter(({ quote }) => request.text.includes(quote)).map((fact) => ({
    ...fact,
    factuality: 'CT+',
    polarity: '+',
  }));
  return { parts: [text(JSON.stringify({ facts }))] };
};

const brain = makeTestBrain();

// One memory stands in for each test's space, so every test starts with an empty one.
afterEach(() => brain.reset());

const TestLayer = Layer.merge(brain.layer, testSpaceLayer).pipe(
  Layer.provideMerge(
    AssistantTestLayer({
      extraServices: Layer.merge(brain.layer, testSpaceLayer),
      operationHandlers: AgentOperationHandlerSet,
      types: [
        Agent.Agent,
        Agent.Session,
        Skill.Skill,
        Feed.Feed,
        Text.Text,
        Instructions.Instructions,
        Person.Person,
        Organization.Organization,
        HasSubject.HasSubject,
        Goal.Goal,
        Mode.Mode,
        Relay.Relay,
        Message.Message,
        Markdown.Document,
      ],
      skills: [ConversationSkill.make(), RelaySkill.make(), ModesSkill.make(), GoalsSkill.make()],
      aiService: ScriptedLanguageModel.scriptedAiService(script),
    }),
  ),
);

/** The agent's facts as its brain holds them. */
const brainFacts = (agent: Agent.Agent) => BrainService.BrainService.use((service) => service.query(agent.id, {}));

/** How many feeds the space holds: reading a source must not add one. */
const feedCount = Database.query(Filter.type(Feed.Feed)).run.pipe(Effect.map((feeds) => feeds.length));

describe('ReadSource', () => {
  it.effect(
    "pushes the document's facts, attributed to their speakers, to the agent's brain and writes nothing to the space",
    Effect.fnUntraced(
      function* ({ expect }) {
        const dima = yield* Database.add(
          Person.make({
            fullName: 'Dima',
            preferredName: 'Dima',
            identities: [{ label: ChatParticipant.IDENTITY_LABEL, value: TEST_MEMBERS.dima }],
          }),
        );
        const document = yield* Database.add(Markdown.make({ name: 'CI triage', content: TRANSCRIPT }));
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const agent = yield* Database.load(agentRef);
        const chatsBefore = (yield* Database.query(Filter.type(Agent.Session)).run).length;
        const feedsBefore = yield* feedCount;

        const result = yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(document),
        });
        expect(result).toEqual({ facts: 3, fired: [], undelivered: [] });
        // A direct model call: reading creates no conversation, and the facts stay out of the space.
        expect((yield* Database.query(Filter.type(Agent.Session)).run).length).toBe(chatsBefore);
        expect(yield* feedCount).toBe(feedsBefore);

        const facts = yield* brainFacts(agent);
        expect(facts).toHaveLength(3);
        const owns = facts.find((fact) => fact.assertion.predicate === 'owns');
        expect(owns?.attribution).toMatchObject({
          agent: TEST_MEMBERS.dima,
          agentLabel: 'Dima',
          source: Obj.getURI(document),
        });
        // A member named in a fact is keyed by their DID; the name stays the label.
        expect(owns?.assertion.subject).toEqual({
          kind: 'entity',
          entity: TEST_MEMBERS.dima,
          label: 'Dima',
          type: 'person',
        });
        // Each statement lives in a named graph that carries its speaker's provenance.
        expect(owns?.graph).toMatch(/^https:\/\/dxos\.org\/semantic\/graph\//);
        expect(owns?.attribution.generatedAtTime).toBeTypeOf('string');
        expect(facts.find((fact) => fact.assertion.predicate === 'reviews')?.illocution?.force).toBe('commissive');

        // A document is read whole every time; the brain keeps one copy of each fact.
        yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(document),
        });
        expect(yield* brainFacts(agent)).toHaveLength(3);
        expect(yield* feedCount).toBe(feedsBefore);

        // Recall finds the facts about a person, or said by them, by their DID; Josiah's are left out.
        const recalled = yield* Operation.invoke(MemoryOperation.Recall, { subject: Ref.make<Obj.Unknown>(dima) });
        expect(recalled.facts.map(({ fact }) => fact).sort()).toEqual([
          'Dima owns indexer',
          'race is in v12 index migration',
        ]);
        expect(recalled.facts[0]).toMatchObject({ speaker: 'Dima', sourceName: 'CI triage' });
        const searched = yield* Operation.invoke(MemoryOperation.Recall, { query: 'migration', limit: 1 });
        expect(searched.facts.map(({ fact }) => fact)).toEqual(['race is in v12 index migration']);

        // The Brain companion lists what the brain returns, shaped as its Facts list shows it.
        const snapshot = yield* Operation.invoke(TriggerOperation.InspectBrain, { agent: agentRef });
        expect(
          BrainInspection.make(snapshot)
            .facts.map(({ text }) => text)
            .sort(),
        ).toEqual(['Dima owns indexer', 'Josiah reviews fix', 'race is in v12 index migration']);

        // A fact filed under a document goes with it, before anything has cleaned up the memory.
        const chapter = yield* Database.add(Markdown.make({ name: 'Chapter', content: '' }));
        const brain = yield* BrainService.BrainService;
        const conversation = Fact.SourceUri.make(Obj.getURI(chapter));
        const source = Fact.SourceUri.make(`${conversation}#1`);
        const filed = facts.map((fact) => ({
          ...fact,
          id: Fact.FactId.make(`${fact.id}-filed`),
          graph: undefined,
          attribution: { ...fact.attribution, source, conversation },
        }));
        yield* brain.push(agent.id, filed);
        const both = yield* Operation.invoke(MemoryOperation.Recall, {});
        expect(both.facts.map(({ sourceName }) => sourceName).sort()).toEqual([
          'CI triage',
          'CI triage',
          'CI triage',
          'Chapter',
          'Chapter',
          'Chapter',
        ]);
        yield* Database.remove(chapter);
        yield* Database.flush();
        expect((yield* Operation.invoke(MemoryOperation.Recall, {})).facts).toHaveLength(3);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'reads a chat incrementally from the cursor the brain keeps with its facts',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const agent = yield* Database.load(agentRef);
        const chat = yield* Agent.loadSession(agent);
        if (!chat) {
          return expect.unreachable('The agent has a chat.');
        }
        const feed = yield* Database.load(chat.feed);
        const message = Message.make({
          sender: { role: 'user', name: 'Dima' },
          blocks: [{ _tag: 'text', text: 'I own the indexer.' }],
        });
        yield* Feed.append(feed, [message]);
        yield* Database.flush();
        const feedsBefore = yield* feedCount;

        const result = yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(chat),
        });
        expect(result.facts).toBe(1);
        const [fact] = yield* brainFacts(agent);
        expect(fact.attribution).toMatchObject({
          agent: TEST_MEMBERS.dima,
          source: Obj.getURI(message),
          generatedAtTime: message.created,
        });
        expect(yield* BrainService.BrainService.use((service) => service.readThrough(agent.id, Obj.getURI(chat)))).toBe(
          Obj.getURI(message),
        );
        expect(yield* feedCount).toBe(feedsBefore);

        // Nothing new reaches no model and pushes nothing; a new message adds only its facts.
        const before = extractions.count;
        const unchanged = yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(chat),
        });
        expect(unchanged).toEqual({ facts: 0, fired: [], undelivered: [] });
        expect(extractions.count).toBe(before);
        const next = Message.make({
          sender: { role: 'user', name: 'Josiah' },
          blocks: [{ _tag: 'text', text: 'I will review the fix.' }],
        });
        yield* Feed.append(feed, [next]);
        yield* Database.flush();
        const added = yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(chat),
        });
        expect(added.facts).toBe(1);
        expect((yield* brainFacts(agent)).map((fact) => fact.assertion.predicate).sort()).toEqual(['owns', 'reviews']);
        expect(yield* BrainService.BrainService.use((service) => service.readThrough(agent.id, Obj.getURI(chat)))).toBe(
          Obj.getURI(next),
        );
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "attributes a private chat's unnamed prompts to the person it is with",
    Effect.fnUntraced(
      function* ({ expect }) {
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const { chat: chatRef } = yield* Operation.invoke(AgentOperation.OpenPrivateChat, {
          agent: agentRef,
          identityDid: 'did:halo:dima',
          name: 'Dima',
        });
        const chat = yield* Database.load(chatRef);
        const feed = yield* Database.load(chat.feed);
        yield* Feed.append(feed, [
          Message.make({ sender: { role: 'user' }, blocks: [{ _tag: 'text', text: 'I own the indexer.' }] }),
        ]);
        yield* Database.flush();

        yield* Operation.invoke(AgentOperation.ReadSource, { agent: agentRef, source: Ref.make<Obj.Unknown>(chat) });
        const [fact] = yield* brainFacts(yield* Database.load(agentRef));
        expect(fact.attribution.agent).toBe('did:halo:dima');
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'omits a decision whose speaker nothing identifies, and keeps the rest of the line',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const agent = yield* Database.load(agentRef);
        const chat = yield* Agent.loadSession(agent);
        if (!chat) {
          return expect.unreachable('The agent has a chat.');
        }
        const feed = yield* Database.load(chat.feed);
        yield* Feed.append(feed, [
          Message.make({
            sender: { role: 'user' },
            blocks: [
              { _tag: 'text', text: 'We decided to ship offline mode. Offline mode depends on background sync.' },
            ],
          }),
        ]);
        yield* Database.flush();

        yield* Operation.invoke(AgentOperation.ReadSource, { agent: agentRef, source: Ref.make<Obj.Unknown>(chat) });
        const facts = yield* brainFacts(agent);
        expect(facts.map(({ assertion }) => assertion.predicate)).toEqual(['depends on']);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'reads a chat again from the start once the brain has lost its facts',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const agent = yield* Database.load(agentRef);
        const chat = yield* Agent.loadSession(agent);
        if (!chat) {
          return expect.unreachable('The agent has a chat.');
        }
        const feed = yield* Database.load(chat.feed);
        yield* Feed.append(feed, [
          Message.make({
            sender: { role: 'user', name: 'Dima' },
            blocks: [{ _tag: 'text', text: 'I own the indexer.' }],
          }),
        ]);
        yield* Database.flush();
        yield* Operation.invoke(AgentOperation.ReadSource, { agent: agentRef, source: Ref.make<Obj.Unknown>(chat) });

        // As the in-memory brain is after a reload: the facts and the cursor are gone together.
        const store = brain.facts(agent.id);
        if (!store) {
          return expect.unreachable('The read stored facts.');
        }
        yield* store.clear();
        expect((yield* Operation.invoke(MemoryOperation.Recall, {})).facts).toEqual([]);

        // With no cursor the chat is read again from the start, and the brain recovers its facts.
        const reread = yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(chat),
        });
        expect(reread.facts).toBe(1);
        expect((yield* Operation.invoke(MemoryOperation.Recall, {})).facts.map(({ fact }) => fact)).toEqual([
          'Dima owns indexer',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a prompt the feed holds twice once, and takes no facts from the agent's own replies",
    Effect.fnUntraced(
      function* ({ expect }) {
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const agent = yield* Database.load(agentRef);
        const chat = yield* Agent.loadSession(agent);
        if (!chat) {
          return expect.unreachable('The agent has a chat.');
        }
        const said = (role: 'user' | 'assistant', name: string, text: string) =>
          Message.make({ sender: { role, name }, blocks: [{ _tag: 'text', text }] });
        const feed = yield* Database.load(chat.feed);
        yield* Feed.append(feed, [
          // As a prompt queued for a running agent: once as queued, once as the turn's own copy.
          said('user', 'Dima', 'I own the indexer.'),
          said('user', 'Dima', 'I own the indexer.'),
          said('assistant', 'Kai', 'The race is in the v12 index migration.'),
        ]);
        yield* Database.flush();

        const read = yield* Operation.invoke(AgentOperation.ReadSource, {
          agent: agentRef,
          source: Ref.make<Obj.Unknown>(chat),
        });
        expect(read.facts).toBe(1);
        expect((yield* Operation.invoke(MemoryOperation.Recall, {})).facts.map(({ fact }) => fact)).toEqual([
          'Dima owns indexer',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
    { timeout: 60_000 },
  );

  it.effect(
    'requires a source, or a url with its text',
    Effect.fnUntraced(
      function* ({ expect }) {
        const { agent } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const exit = yield* Operation.invoke(AgentOperation.ReadSource, { agent, url: 'https://example.com' }).pipe(
          Effect.exit,
        );
        expect(Exit.isFailure(exit)).toBe(true);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'recall finds facts minted under a person’s accounts in other sources, tied by strong identifiers only',
    Effect.fnUntraced(
      function* ({ expect }) {
        const dmytro = yield* Database.add(Person.make({ fullName: 'Dmytro Maretskyi' }));
        const { agent: agentRef } = yield* Operation.invoke(AgentOperation.CreateAgent, { name: 'Kai' });
        const agent = yield* Database.load(agentRef);
        const fact = (
          id: string,
          subject: string,
          predicate: string,
          object: Fact.Encoded['assertion']['object'],
          source: string,
        ): Fact.Fact =>
          Fact.make({
            id,
            assertion: { subject: { kind: 'entity', entity: subject }, predicate, object },
            factuality: { value: 'CT+', polarity: '+' },
            attribution: { source, generatedAtTime: '2026-10-14T10:00:00.000Z' },
            recordedAt: '2026-10-14T10:00:00.000Z',
            extractor: { id: 'test', model: 'test', version: '1' },
            sourceHash: id,
          });
        const brain = yield* BrainService.BrainService;
        yield* brain.push(agent.id, [
          // The roster resolved the name to the Person and named their Discord account.
          fact(
            'r1',
            Obj.getURI(dmytro),
            'has-account',
            { kind: 'entity', entity: 'dmaretskyi' },
            'https://dxos.org/team',
          ),
          // Discord keyed the speaker by their handle; they said where they are and gave their email address.
          fact('d1', 'dmaretskyi', 'located-in', { kind: 'entity', entity: 'bangkok' }, 'discord'),
          fact('d2', 'dmaretskyi', 'has-account', { kind: 'literal', literal: 'dmytro@braneframe.com' }, 'discord'),
          // Someone else's account: no identifier ties it to Dmytro, so it is left out.
          fact('o1', 'rich', 'has-account', { kind: 'entity', entity: 'richburdon' }, 'discord'),
          // A stranger whose handle is Dmytro's first name: the name matches that fact directly, but never widens
          // recall to the stranger's other facts.
          fact('s1', 'stranger', 'has-account', { kind: 'entity', entity: 'dmytro' }, 'discord'),
          fact('s2', 'stranger', 'located-in', { kind: 'entity', entity: 'lisbon' }, 'discord'),
        ]);

        const recalled = yield* Operation.invoke(MemoryOperation.Recall, { subject: Ref.make<Obj.Unknown>(dmytro) });
        expect(recalled.facts.map(({ fact }) => fact).sort()).toEqual([
          'dmaretskyi has account dmytro@braneframe.com',
          'dmaretskyi located in bangkok',
          `${Obj.getURI(dmytro)} has account dmaretskyi`,
          'stranger has account dmytro',
        ]);
      },
      Effect.provide(TestLayer),
      TestHelpers.provideTestContext,
    ),
  );
});
