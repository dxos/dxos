//
// Copyright 2026 DXOS.org
//

import { describe, expect, it } from '@effect/vitest';
import * as Context from 'effect/Context';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';
import * as Schema from 'effect/Schema';

import { AssistantTestLayer } from '@dxos/agent-runtime/testing';
import { AiContext } from '@dxos/assistant';
import * as Agent from '@dxos/compute/Agent';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import * as Process from '@dxos/compute/Process';
import * as Skill from '@dxos/compute/Skill';
import * as Spec from '@dxos/compute/Spec';
import * as Template from '@dxos/compute/Template';
import { Database, Feed, Filter, Obj, Ref, Registry, Type } from '@dxos/echo';
import * as EffectEx from '@dxos/effect/EffectEx';
import { TestHelpers } from '@dxos/effect/testing';
import { DXN, EntityId, type URI } from '@dxos/keys';
import { Text } from '@dxos/schema';

import {
  AskToEnablePlugin,
  CreateSkill,
  EnableSkills,
  QueryOperations,
  QuerySkills,
  QueryTypes,
  ReadSkill,
  Search,
  UpdateSkill,
} from './operations/definitions.ts';
import { SkillManagerHandlers } from './operations/index.ts';
import * as SkillManagerSkill from './SkillManagerSkill.ts';

EntityId.dangerouslyDisableRandomness();

class Ticket extends Type.makeObject<Ticket>(DXN.make('com.example.type.ticket', '0.1.0'))(
  Schema.Struct({ title: Schema.String, priority: Schema.optional(Schema.Number) }),
) {}

/** A field with five tagged variants, which a list of every type names by its tags alone. */
class Note extends Type.makeObject<Note>(DXN.make('com.example.type.note', '0.1.0'))(
  Schema.Struct({
    block: Schema.Union(['a', 'b', 'c', 'd', 'e'].map((tag) => Schema.TaggedStruct(tag, { text: Schema.String }))),
  }),
) {}

/** A type a skill manages, as a project is managed by the project skill. */
class Notebook extends Type.makeObject<Notebook>(DXN.make('com.example.type.notebook', '0.1.0'))(
  Schema.Struct({ name: Schema.String }).pipe(Skill.SkillsAnnotation.set(['com.example.skill.notes'])),
) {}

const Score = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.score'),
    name: 'Score',
    description: 'Scores a title for urgency. Returns its length.',
  },
  input: Schema.Struct({ title: Schema.String, ticket: Schema.optional(Ref.Ref(Ticket)) }),
  output: Schema.Number,
});

/** What code that changes objects itself does without an operation, as `space.updateObject` is. */
const Rescore = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.rescore'),
    name: 'Rescore',
    description: "Rewrites a ticket's priority in place.",
  },
  input: Schema.Struct({ ticket: Ref.Ref(Ticket), priority: Schema.Number }),
  output: Schema.Void,
}).pipe(Operation.hiddenInCodeMode);

const AddNote = Operation.make({
  meta: {
    key: DXN.make('com.example.operation.addNote'),
    name: 'Add note',
    description: 'Adds a note to the notebook.',
  },
  input: Schema.Struct({ text: Schema.String }),
  output: Schema.String,
});

const Archive = Operation.make({
  meta: { key: DXN.make('com.example.operation.archive'), name: 'Archive', description: 'Archives everything.' },
  input: Schema.Struct({}),
  output: Schema.Void,
});

const handlers = OperationHandlerSet.make(
  Score.pipe(Operation.withHandler(({ title }) => Effect.succeed(title.length))),
  Rescore.pipe(Operation.withHandler(() => Effect.void)),
  AddNote.pipe(Operation.withHandler(() => Effect.succeed('noted'))),
  Archive.pipe(Operation.withHandler(() => Effect.void)),
);

/** Enabled in the conversation below. */
const ScoreSkill = Skill.make({
  key: 'com.example.skill.score',
  name: 'Scoring',
  description: 'Scores titles.',
  instructions: Template.make({ source: 'Score titles before ranking them.' }),
  tools: Skill.toolDefinitions({ operations: [Score, Rescore] }),
});

/** Not enabled, but an agent may enable it. */
const NotesSkill = Skill.make({
  key: 'com.example.skill.notes',
  name: 'Notes',
  description: 'Keeps a notebook.',
  instructions: Template.make({ source: 'Write notes in lower case.' }),
  tools: Skill.toolDefinitions({ operations: [AddNote] }),
  resources: {
    'style.md':
      '# Style\n\nKeep notes short.\n\n## Margins\n\nWrite marginalia in italics, beside the line they gloss.',
  },
  agentCanEnable: true,
});

/** Neither enabled nor enableable. */
const HiddenSkill = Skill.make({
  key: 'com.example.skill.hidden',
  name: 'Hidden',
  instructions: Template.make({ source: 'Never shown.' }),
  tools: Skill.toolDefinitions({ operations: [Archive] }),
});

/** A skill whose template cannot render: an operation input that names no operation is a defect. */
const BrokenSkill = Skill.make({
  key: 'com.example.skill.broken',
  name: 'Broken',
  instructions: Template.make({ source: '{{value}}', inputs: [{ name: 'value', kind: 'operation' }] }),
  agentCanEnable: true,
});

const TestLayer = AssistantTestLayer({
  operationHandlers: [SkillManagerHandlers, handlers],
  types: [Ticket, Note, Notebook, Feed.Feed, Skill.Skill],
  skills: [ScoreSkill, NotesSkill, HiddenSkill, BrokenSkill],
});

class TestConversation extends Context.Service<TestConversation, { conversation: URI.URI }>()(
  '@dxos/assistant-toolkit/LookupTestConversation',
) {}

/** A conversation with Scoring enabled, as `enable-skills` would leave it. */
const ConversationLayer = Layer.unwrap(
  Effect.gen(function* () {
    const feed = yield* Database.add(Feed.make());
    const runtime = yield* Effect.context<Database.Service>();
    const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
    yield* Effect.promise(() => binder.bind({ skills: [Ref.fromURI(Skill.registryURI('com.example.skill.score'))] }));
    return Layer.succeed(TestConversation, { conversation: Obj.getURI(feed) });
  }),
);

const provideTestLayers = Effect.provide(ConversationLayer.pipe(Layer.provideMerge(TestLayer)));

/** The conversation's bound skills, read through a binder of its own since the test runs outside its process. */
const boundSkills = Effect.gen(function* () {
  const { conversation } = yield* TestConversation;
  const feed = yield* Database.resolve(conversation, Feed.Feed).pipe(Effect.orDie);
  const runtime = yield* Effect.context<Database.Service>();
  const binder = yield* EffectEx.acquireReleaseResource(() => new AiContext.Binder({ feed, runtime }));
  yield* Effect.promise(() => binder.sync());
  return binder.getSkills();
}).pipe(Effect.scoped);

const spaceSkills = Database.query(Filter.type(Skill.Skill)).run;

/** Keys as the registry may spell them, with or without `dxn:`. */
const bare = (key: string) => key.replace(/^dxn:/, '');

describe('Skill Manager lookups', () => {
  it.effect(
    'query-skills lists every skill, saying which are enabled here and which an agent may enable',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const rows = yield* Operation.invoke(QuerySkills, {}, { conversation });
        expect(rows.map(({ key, enabled, agentCanEnable }) => ({ key, enabled, agentCanEnable }))).toEqual([
          { key: 'com.example.skill.broken', enabled: false, agentCanEnable: true },
          { key: 'com.example.skill.hidden', enabled: false, agentCanEnable: false },
          { key: 'com.example.skill.notes', enabled: false, agentCanEnable: true },
          { key: 'com.example.skill.score', enabled: true, agentCanEnable: false },
        ]);
        expect(rows.every((row) => row.instructions === undefined && row.operations === undefined)).toBe(true);
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "query-skills by key gives the skill's instructions and operations",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const [notes] = yield* Operation.invoke(QuerySkills, { keys: ['com.example.skill.notes'] }, { conversation });
        expect(notes.instructions).toEqual('Write notes in lower case.');
        expect(notes.operations).toEqual([
          expect.objectContaining({
            tool: Skill.toolName(AddNote),
            name: 'Add note',
            description: 'Adds a note to the notebook.',
            skill: 'com.example.skill.notes',
            enabled: false,
          }),
        ]);
        expect(bare(notes.operations?.[0].key ?? '')).toEqual('com.example.operation.addNote');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'query-operations searches the skills the agent can use, never a hidden one',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const query = (input: { query?: string; skill?: string }) =>
          Operation.invoke(QueryOperations, input, { conversation }).pipe(
            Effect.map((rows) => rows.map(({ key, skill, enabled }) => ({ key: bare(key), skill, enabled }))),
          );
        expect(yield* query({ query: 'urgency' })).toEqual([
          { key: 'com.example.operation.score', skill: 'com.example.skill.score', enabled: true },
        ]);
        expect(yield* query({ query: 'notebook' })).toEqual([
          { key: 'com.example.operation.addNote', skill: 'com.example.skill.notes', enabled: false },
        ]);
        expect(yield* query({ query: 'archive' })).toEqual([]);
        expect(yield* query({ skill: 'com.example.skill.notes' })).toEqual(yield* query({ query: 'notebook' }));

        // A list cuts a description to its first sentence; a lookup by key gives it whole.
        const [listed] = yield* Operation.invoke(QueryOperations, { query: 'urgency' }, { conversation });
        expect(listed.description).toEqual('Scores a title for urgency.');
        expect(listed.input).toBeUndefined();
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "query-operations by key gives the operation's input, refs as Ref<typename>",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const [score] = yield* Operation.invoke(
          QueryOperations,
          { keys: ['com.example.operation.score'] },
          { conversation },
        );
        expect(score.description).toEqual('Scores a title for urgency. Returns its length.');
        expect(score.input).toEqual('{ title: string, ticket?: Ref<com.example.type.ticket> }');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'query-types searches the registered types and gives their fields on lookup',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        expect(yield* Operation.invoke(QueryTypes, { query: 'ticket' }, { conversation })).toEqual([
          {
            typename: 'com.example.type.ticket',
            dxn: String(DXN.make('com.example.type.ticket', '0.1.0')),
            kind: 'object',
          },
        ]);
        const [ticket] = yield* Operation.invoke(
          QueryTypes,
          { typenames: ['com.example.type.ticket'] },
          { conversation },
        );
        expect(ticket.fields).toEqual('title: string, priority?: number');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'query-types names the skills that manage a type, so the model creates its objects with their operations',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        expect(yield* Operation.invoke(QueryTypes, { query: 'notebook' }, { conversation })).toEqual([
          {
            typename: 'com.example.type.notebook',
            dxn: String(DXN.make('com.example.type.notebook', '0.1.0')),
            kind: 'object',
            skills: ['com.example.skill.notes'],
          },
        ]);
        const [notebook] = yield* Operation.invoke(
          QueryTypes,
          { typenames: ['com.example.type.notebook'] },
          { conversation },
        );
        expect(notebook.skills).toEqual(['com.example.skill.notes']);
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'the tool-calling instructions list every skill and its flags; the code-mode ones list none and give no MCP',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const render = (skill: Skill.Skill) =>
          Template.processTemplate(skill.instructions).pipe(
            Effect.provide(Operation.withInvocationOptions({ conversation })),
          );
        const listing = yield* render(SkillManagerSkill.make());
        expect(listing).toContain('- com.example.skill.score "Scoring" -- Scores titles. [enabled]');
        expect(listing).toContain('- com.example.skill.notes "Notes" -- Keeps a notebook. [agent-can-enable]');

        const codeMode = yield* render(SkillManagerSkill.makeForCodeMode());
        expect(codeMode).toContain('The skills enabled in this conversation are stated in this prompt');
        expect(codeMode).not.toContain('com.example.skill');
        // The lookups only: an MCP connection is a bound Skill Manager's to give, not every conversation's.
        expect(SkillManagerSkill.makeForCodeMode().tools).toEqual(
          Skill.toolDefinitions({
            operations: [
              Search,
              ReadSkill,
              QuerySkills,
              EnableSkills,
              QueryOperations,
              QueryTypes,
              AskToEnablePlugin,
              CreateSkill,
              UpdateSkill,
            ],
          }),
        );
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'query-skills by key still returns the other skills when one template cannot render',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const rows = yield* Operation.invoke(
          QuerySkills,
          { keys: ['com.example.skill.broken', 'com.example.skill.notes'] },
          { conversation },
        );
        expect(rows.map(({ key, instructions }) => ({ key, instructions }))).toEqual([
          { key: 'com.example.skill.broken', instructions: undefined },
          { key: 'com.example.skill.notes', instructions: 'Write notes in lower case.' },
        ]);
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'query-types by typename spells out every variant of a union, which a list names by its tags',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const [note] = yield* Operation.invoke(QueryTypes, { typenames: ['com.example.type.note'] }, { conversation });
        expect(note.fields).toContain('{ _tag: "e", text: string }');
        expect(note.fields).not.toContain('…');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "search finds a skill resource's passage through the full-text index, and an operation by its description",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const [style] = yield* Operation.invoke(Search, { query: 'marginalia' }, { conversation });
        expect(style).toEqual(
          expect.objectContaining({
            kind: 'resource',
            key: 'com.example.skill.notes',
            resource: 'style.md',
            enabled: false,
          }),
        );
        expect(style.passage).toEqual('## Margins\n\nWrite marginalia in italics, beside the line they gloss.');

        const hits = yield* Operation.invoke(Search, { query: 'urgency' }, { conversation });
        expect(hits.map(({ kind, key }) => ({ kind, key: bare(key) }))).toContainEqual({
          kind: 'operation',
          key: 'com.example.operation.score',
        });
        // An operation the query names comes before documents that merely use the same words.
        const [named] = yield* Operation.invoke(Search, { query: 'add note' }, { conversation });
        expect({ kind: named.kind, key: bare(named.key) }).toEqual({
          kind: 'operation',
          key: 'com.example.operation.addNote',
        });
        // A query that names a type finds the type, with its fields, before operations that mention it.
        const [type] = yield* Operation.invoke(Search, { query: 'ticket' }, { conversation });
        expect(type).toEqual(
          expect.objectContaining({
            kind: 'type',
            name: 'com.example.type.ticket',
            fields: 'title: string, priority?: number',
          }),
        );
        // A hidden skill's operations are not offered, so search does not show them.
        const archive = yield* Operation.invoke(Search, { query: 'archives everything' }, { conversation });
        expect(archive.filter(({ kind }) => kind === 'operation')).toEqual([]);
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "read-skill gives a skill's instructions with its resources' names, or one resource whole",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        expect(yield* Operation.invoke(ReadSkill, { key: 'com.example.skill.notes' }, { conversation })).toEqual(
          'Write notes in lower case.\n\nResources (read one with its name): `style.md`',
        );
        expect(
          yield* Operation.invoke(
            ReadSkill,
            { key: 'com.example.skill.notes', resource: 'style.md' },
            { conversation },
          ),
        ).toContain('Write marginalia in italics');
        const missing = yield* Effect.exit(
          Operation.invoke(ReadSkill, { key: 'com.example.skill.notes', resource: 'other.md' }, { conversation }),
        );
        expect(String(missing)).toContain('style.md');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "read-skill reads a resource from the registry copy when the space's fork of the skill predates it",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        yield* Database.add(
          Skill.make({
            key: 'com.example.skill.notes',
            name: 'Notes',
            instructions: Template.make({ source: 'Write notes in UPPER case.' }),
          }),
        );
        yield* Database.flush();

        expect(yield* Operation.invoke(ReadSkill, { key: 'com.example.skill.notes' }, { conversation })).toEqual(
          'Write notes in UPPER case.\n\nResources (read one with its name): `style.md`',
        );
        expect(
          yield* Operation.invoke(
            ReadSkill,
            { key: 'com.example.skill.notes', resource: 'style.md' },
            { conversation },
          ),
        ).toContain('Write marginalia in italics');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'search marks an operation hidden in code mode, which code that changes objects itself cannot call',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const [rescore] = yield* Operation.invoke(Search, { query: 'rewrites priority' }, { conversation });
        expect({ key: bare(rescore.key), hiddenInCodeMode: rescore.hiddenInCodeMode }).toEqual({
          key: 'com.example.operation.rescore',
          hiddenInCodeMode: true,
        });
        const [score] = yield* Operation.invoke(Search, { query: 'urgency' }, { conversation });
        expect(score.hiddenInCodeMode).toBeUndefined();
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it('search declares the services it reads the enabled skills through, since a host gives only those', () => {
    expect(Search.services).toEqual(expect.arrayContaining([Agent.Service, Process.ManagerService]));
  });

  it.effect(
    "search finds a passage of a plugin's spec, which a skill links by URI and which keeps its text apart",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const text = Text.make({
          content: '# Ledger\n\n## Reconciliation\n\nEvery entry balances against its counterpart.',
        });
        const spec = Obj.make(Spec.Spec, {
          [Obj.Meta]: { key: 'com.example.plugin.ledger.spec' },
          name: 'Ledger',
          dialects: [],
          content: Ref.make(text),
        });
        const skill = Skill.make({
          key: 'com.example.skill.ledger',
          name: 'Ledger',
          agentCanEnable: true,
          resources: { spec: Ref.fromURI(Skill.registryURI('com.example.plugin.ledger.spec')) },
        });
        (yield* Registry.Service).add([...Skill.registryEntities(skill), spec, text]);

        const [hit] = yield* Operation.invoke(Search, { query: 'counterpart' }, { conversation });
        expect(hit).toEqual(
          expect.objectContaining({ kind: 'resource', key: 'com.example.skill.ledger', resource: 'spec' }),
        );
        expect(hit.passage).toEqual('## Reconciliation\n\nEvery entry balances against its counterpart.');
        expect(
          yield* Operation.invoke(ReadSkill, { key: 'com.example.skill.ledger', resource: 'spec' }, { conversation }),
        ).toContain('# Ledger');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );
  it.effect(
    'enable-skills binds a registry skill by reference and copies nothing into the space',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const { enabled, rejected } = yield* Operation.invoke(
          EnableSkills,
          { keys: ['com.example.skill.notes'] },
          { conversation },
        );
        expect(enabled.map(Skill.getKey)).toEqual(['com.example.skill.notes']);
        expect(rejected).toEqual([]);
        expect(yield* spaceSkills).toEqual([]);

        const notes = (yield* boundSkills).find((skill) => Obj.getMeta(skill).key === 'com.example.skill.notes');
        expect(notes).toBeDefined();
        expect(notes && Obj.getDatabase(notes)).toBeUndefined();
        expect(notes?.tools).toEqual(Skill.toolDefinitions({ operations: [AddNote] }));
        expect(yield* Operation.invoke(ReadSkill, { key: 'com.example.skill.notes' }, { conversation })).toContain(
          'Write notes in lower case.',
        );
        const [addNote] = yield* Operation.invoke(QueryOperations, { query: 'notebook' }, { conversation });
        expect(addNote.enabled).toBe(true);
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'enable-skills rejects an unknown key and a skill an agent may not enable',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const { enabled, rejected } = yield* Operation.invoke(
          EnableSkills,
          { keys: ['com.example.skill.missing', 'com.example.skill.hidden'] },
          { conversation },
        );
        expect(enabled).toEqual([]);
        expect(rejected.map(({ key }) => key)).toEqual(['com.example.skill.missing', 'com.example.skill.hidden']);
        expect(rejected[0].reason).toContain('not found');
        expect(rejected[1].reason).toContain('agentCanEnable');
        expect((yield* boundSkills).map(Skill.getKey)).toEqual(['com.example.skill.score']);
        expect(yield* spaceSkills).toEqual([]);
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "enable-skills binds the space's fork of a registry skill, which carries the user's edits",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const fork = yield* Database.add(
          Skill.make({
            key: 'com.example.skill.notes',
            name: 'Notes',
            instructions: Template.make({ source: 'Write notes in UPPER case.' }),
            agentCanEnable: true,
          }),
        );
        yield* Database.flush();

        const { enabled } = yield* Operation.invoke(
          EnableSkills,
          { keys: ['com.example.skill.notes'] },
          { conversation },
        );
        expect(enabled.map((skill) => skill.id)).toEqual([fork.id]);
        expect((yield* spaceSkills).map((skill) => skill.id)).toEqual([fork.id]);

        const notes = (yield* boundSkills).find((skill) => Obj.getMeta(skill).key === 'com.example.skill.notes');
        expect(notes?.id).toEqual(fork.id);
        expect(yield* Operation.invoke(ReadSkill, { key: 'com.example.skill.notes' }, { conversation })).toContain(
          'Write notes in UPPER case.',
        );
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'a host with no plugin registry offers no disabled plugins, and a request to enable one is unavailable',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const hits = yield* Operation.invoke(Search, { query: 'notes plugin' }, { conversation });
        expect(hits.filter(({ kind }) => kind === 'plugin')).toEqual([]);
        expect(
          yield* Operation.invoke(AskToEnablePlugin, { plugin: 'org.dxos.plugin.notes' }, { conversation }),
        ).toEqual({ status: 'unavailable' });
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    'create-skill puts a skill in the space and enables it here; update-skill appends to its instructions',
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const created = yield* Operation.invoke(
          CreateSkill,
          {
            name: 'Portfolio preferences',
            description: "The user's preferences for managing their portfolio.",
            instructions: '# Preferences\n\n- Rebalance quarterly.',
            tools: ['com.example.operation.score'],
          },
          { conversation },
        );
        expect(created).toEqual(expect.objectContaining({ key: 'user.skill.portfolioPreferences', enabled: true }));

        const [skill] = yield* spaceSkills;
        expect(Skill.getKey(skill)).toEqual('user.skill.portfolioPreferences');
        expect(skill.name).toEqual('Portfolio preferences');
        expect(skill.description).toEqual("The user's preferences for managing their portfolio.");
        expect(skill.agentCanEnable).toBe(true);
        expect(skill.tools).toEqual(Skill.toolDefinitions({ operations: [Score] }));
        expect(String(Obj.getURI(skill))).toEqual(created.uri);

        const bound = (yield* boundSkills).find((candidate) => candidate.id === skill.id);
        expect(bound).toBeDefined();
        expect(yield* Template.processTemplate(skill.instructions)).toEqual('# Preferences\n\n- Rebalance quarterly.');

        yield* Operation.invoke(UpdateSkill, { key: created.key, append: '- Keep 10% in cash.' }, { conversation });
        expect(
          yield* Operation.invoke(ReadSkill, { key: 'user.skill.portfolioPreferences' }, { conversation }),
        ).toEqual('# Preferences\n\n- Rebalance quarterly.\n\n- Keep 10% in cash.');

        yield* Operation.invoke(UpdateSkill, { key: created.key, instructions: 'Hold.' }, { conversation });
        expect(yield* Template.processTemplate(skill.instructions)).toEqual('Hold.');

        // A second skill of the same name gets a key of its own.
        const second = yield* Operation.invoke(
          CreateSkill,
          { name: 'Portfolio preferences', description: 'Another.', instructions: 'More.', enable: false },
          { conversation },
        );
        expect(second).toEqual(expect.objectContaining({ key: 'user.skill.portfolioPreferences2', enabled: false }));
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );

  it.effect(
    "create-skill refuses a key a skill already has, and update-skill refuses a plugin's skill",
    Effect.fnUntraced(
      function* (_) {
        const { conversation } = yield* TestConversation;
        const taken = yield* Effect.exit(
          Operation.invoke(
            CreateSkill,
            { key: 'com.example.skill.notes', name: 'Notes', description: 'Mine.', instructions: 'Mine.' },
            { conversation },
          ),
        );
        expect(String(taken)).toContain('already has the key');
        expect(yield* spaceSkills).toEqual([]);

        const pluginSkill = yield* Effect.exit(
          Operation.invoke(UpdateSkill, { key: 'com.example.skill.notes', append: 'More.' }, { conversation }),
        );
        expect(String(pluginSkill)).toContain('cannot be changed');
      },
      provideTestLayers,
      TestHelpers.provideTestContext,
    ),
  );
});
