//
// Copyright 2025 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { EXA_API_KEY } from '@dxos/ai/testing';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as AgentOperation from '@dxos/assistant-toolkit/AgentOperation';
import * as ChatContextSkill from '@dxos/assistant-toolkit/ChatContextSkill';
import * as WebSearchSkill from '@dxos/assistant-toolkit/WebSearchSkill';
import * as Instructions from '@dxos/compute/Instructions';
import * as Operation from '@dxos/compute/Operation';
import * as Routine from '@dxos/compute/Routine';
import * as Trigger from '@dxos/compute/Trigger';
import { Feed, Filter, JsonSchema, Obj, Query, Ref, Tag, View } from '@dxos/echo';
import { AccessToken } from '@dxos/link';
import * as AssistantSkill from '@dxos/plugin-assistant/AssistantSkill';
import * as CrmSkill from '@dxos/plugin-crm/CrmSkill';
import * as InboxSkill from '@dxos/plugin-inbox/InboxSkill';
import * as Mailbox from '@dxos/plugin-inbox/Mailbox';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import * as MarkdownSkill from '@dxos/plugin-markdown/MarkdownSkill';
import * as RoutinePlugin from '@dxos/plugin-routine/RoutinePlugin';
import * as DatabaseSkill from '@dxos/plugin-space/DatabaseSkill';
import { ViewModel } from '@dxos/schema';
import * as Cell from '@dxos/storybook-testing/Cell';
import * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import * as StoryHarness from '@dxos/storybook-testing/StoryHarness';
import { Employer, HasConnection, HasSubject, Message, Organization, Person, Pipeline, ProfileOf } from '@dxos/types';
import { trim } from '@dxos/util';

import { type ChatModuleData, StoryRole } from '../../modules/index.ts';
import {
  ResearchInputQueue,
  addTestData,
  createDecorators,
  createTestMailbox,
  loadMockInbox,
  organizations,
  storyParameters,
  testTypes,
} from '../../testing/index.ts';
const meta: Meta<typeof ModuleContainer.Root> = {
  title: 'stories/stories-assistant/chat/Data',
  render: ModuleContainer.Root,
  parameters: storyParameters,
};

export default meta;

type Story = StoryObj<typeof meta>;

/** Echo types used by research-related stories (replaces removed ResearchDataTypes). */
const researchStoryEchoTypes = [Person.Person, Organization.Organization, Message.Message];

const DXOS_DOCUMENT = trim`
  # DXOS
  - ECHO Semantic Graph Database
  - AI-Native workflows
  - Privacy preserving P2P sync
  - Edge computing
  - Flexible access control
  - Open and extensible
`;

/** {@link Default}'s request. */
const RESEARCH_NOTE_REQUESTS = ['Create a research note for the organization.'];

/** {@link WithCRM}'s request. */
const CRM_REQUESTS = ['Research contacts from my recent emails.'];

/**
 * An organization and a document about DXOS, bound to a chat with web search; pick the suggestion above the prompt
 * for a research note.
 */
export const Default: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [MarkdownPlugin, TablePlugin, ThreadPlugin] = await Promise.all([
        import('@dxos/plugin-markdown/MarkdownPlugin'),
        import('@dxos/plugin-table/TablePlugin'),
        import('@dxos/plugin-thread/ThreadPlugin'),
      ]);
      return {
        plugins: [MarkdownPlugin.make(), TablePlugin.make(), ThreadPlugin.make()],
      };
    },
    types: [...researchStoryEchoTypes, Feed.Feed],
    accessTokens: [Obj.make(AccessToken.AccessToken, { source: 'exa.ai', token: EXA_API_KEY })],
    onInit: async ({ space }) => {
      space.db.add(Obj.make(Organization.Organization, { name: 'BlueYard Capital' }));
      space.db.add(Markdown.make({ name: 'DXOS', content: DXOS_DOCUMENT }));
    },
    onChatCreated: async ({ db, binder }) => {
      const organizations = await db.query(Filter.type(Organization.Organization)).run();
      const documents = await db.query(Filter.type(Markdown.Document)).run();
      await binder.bind({ objects: [...organizations, ...documents].map((object) => Ref.make(object)) });
    },
    skills: [
      // AssistantSkill.key
      // TODO(burdon): Too many open-ended tools (querying for tools, querying for schema) confuses the model.
      WebSearchSkill.key,
    ],
  }),
  args: {
    layout: [
      [{ type: StoryRole.Chat, data: { suggestions: RESEARCH_NOTE_REQUESTS } satisfies ChatModuleData }],
      [StoryRole.Graph, StoryRole.ExecutionGraph],
      [StoryRole.Context],
    ],
  },
};

export const WithSearch: Story = {
  decorators: createDecorators({
    types: testTypes,
    onInit: async ({ space }) => {
      await addTestData(space);
    },
  }),
  args: {
    layout: [[StoryRole.Chat], [StoryRole.Graph]],
  },
};

/**
 * Database explorer panel: query bar with graph, object-tree, and cards views.
 */
export const WithDatabase: Story = {
  decorators: createDecorators({
    types: testTypes,
    onInit: async ({ space }) => {
      await addTestData(space);
    },
  }),
  args: {
    layout: [[StoryRole.Database]],
  },
};

export const WithResearchQueue: Story = {
  decorators: createDecorators({
    plugins: [],
    types: [...researchStoryEchoTypes, ResearchInputQueue, Feed.Feed],
    accessTokens: [Obj.make(AccessToken.AccessToken, { source: 'exa.ai', token: EXA_API_KEY })],
    onInit: async ({ space }) => {
      const feed = space.db.add(Feed.make());
      const researchInputQueue = space.db.add(Obj.make(ResearchInputQueue, { feed: Ref.make(feed) }));
      const orgs = organizations.map(({ id: _, ...org }) => Obj.make(Organization.Organization, org));
      await space.db.appendToFeed(feed, orgs);

      const researchPrompt = space.db.add(
        Instructions.make({
          name: 'Research',
          text: 'Research the organization provided as input. Create a research note for it at the end. NOTE: Do mocked research (set mockSearch to true).',
          skills: [Ref.make(WebSearchSkill.make())],
        }),
      );

      space.db.add(
        Trigger.make({
          runnable: Ref.make(Operation.serialize(AgentOperation.RunInstructions)),
          enabled: true,
          spec: Trigger.specFeed(feed),
          input: {
            instructions: Ref.make(researchPrompt),
            input: '{{event.item}}',
          },
        }),
      );
    },
    skills: [WebSearchSkill.key],
  }),
  args: {
    layout: [
      [StoryRole.ResearchInput, StoryRole.ResearchOutput],
      [
        { type: AppSurface.Article, data: { subject: `${RoutinePlugin.meta.profile.key}.space-settings-automation` } },
        StoryRole.Invocations,
        StoryRole.Routine,
        StoryRole.Graph,
      ],
    ],
  },
};

export const WithProject: Story = {
  decorators: createDecorators({
    lazyPlugins: async () => {
      const [InboxPlugin, MarkdownPlugin, PipelinePlugin] = await Promise.all([
        import('@dxos/plugin-inbox/InboxPlugin'),
        import('@dxos/plugin-markdown/MarkdownPlugin'),
        import('@dxos/plugin-pipeline/PipelinePlugin'),
      ]);
      return {
        plugins: [InboxPlugin.make(), MarkdownPlugin.make(), PipelinePlugin.make()],
      };
    },
    accessTokens: [Obj.make(AccessToken.AccessToken, { source: 'exa.ai', token: EXA_API_KEY })],
    types: [
      Tag.Tag,
      Employer.Employer,
      HasConnection.HasConnection,
      HasSubject.HasSubject,
      Message.Message,
      Organization.Organization,
      Person.Person,
      Pipeline.Pipeline,
      View.View,
      Feed.Feed,
    ],
    onInit: async ({ space }) => {
      await addTestData(space);
      const people = await space.db.query(Filter.type(Person.Person)).run();
      const organizations = await space.db.query(Filter.type(Organization.Organization)).run();
      const tag = space.db.add(Tag.make({ label: 'Project' }));
      const tagUri = Obj.getURI(tag);

      people.slice(0, 4).forEach((person) => {
        Obj.update(person, (person) => {
          Obj.getMeta(person).tags = [tag];
        });
      });

      const mailbox = space.db.add(Mailbox.make({ name: 'Mailbox' }));
      await space.db.flush();
      const mailboxFeed = await mailbox.feed.load();
      const messages = createTestMailbox(people);
      await space.db.appendToFeed(mailboxFeed, messages);

      const dxosResearch = space.db.add(
        Markdown.make({
          name: 'DXOS Research',
          content: 'DXOS builds Composer, an open-source AI-powered malleable application.',
        }),
      );
      const blueyardResearch = space.db.add(
        Markdown.make({
          name: 'BlueYard Research',
          content: 'BlueYard is a venture capital firm that invests in early-stage startups.',
        }),
      );
      [dxosResearch, blueyardResearch].forEach((research) => {
        Obj.update(research, (research) => {
          Obj.getMeta(research).tags = [tag];
        });
      });

      const dxos = organizations.find((org) => org.name === 'DXOS')!;
      const blueyard = organizations.find((org) => org.name === 'BlueYard')!;
      [dxos, blueyard].forEach((organization) => {
        Obj.update(organization, (organization) => {
          Obj.getMeta(organization).tags = [tag];
        });
      });

      // TODO(wittjosiah): Support relations.
      // space.db.add(
      //   Relation.make(HasSubject, {
      //     [Relation.Source]: dxosResearch,
      //     [Relation.Target]: dxos,
      //     completedAt: new Date().toISOString(),
      //   }),
      // );
      // space.db.add(
      //   Relation.make(HasSubject, {
      //     [Relation.Source]: blueyardResearch,
      //     [Relation.Target]: blueyard,
      //     completedAt: new Date().toISOString(),
      //   }),
      // );

      const contactsQuery = Query.select(Filter.type(Person.Person)).select(Filter.tag(tagUri));
      const organizationsQuery = Query.select(Filter.type(Organization.Organization)).select(Filter.tag(tagUri));
      const notesQuery = Query.select(Filter.type(Markdown.Document)).select(Filter.tag(tagUri));

      const researchPrompt = space.db.add(
        Instructions.make({
          name: 'Research',
          text: trim`
            Research the organization provided as input.
            Absolutely, in all cases, create a research note for it at the end.
            NOTE: Do mocked research (set mockSearch to true).

            {{organization}}
          `,
          skills: [Ref.make(WebSearchSkill.make())],
        }),
      );

      const researchTrigger = Trigger.make({
        runnable: Ref.make(Operation.serialize(AgentOperation.RunInstructions)),
        enabled: true,
        spec: Trigger.specSubscription(organizationsQuery),
        input: {
          instructions: Ref.make(researchPrompt),
          input: {
            organization: '{{event.subject}}',
          },
        },
      });
      space.db.add(researchTrigger);

      const mailboxView = ViewModel.make({
        query: Query.select(Filter.type(Message.Message)).select(Filter.tag(tagUri)).from(mailbox),
        jsonSchema: JsonSchema.toJsonSchema(Message.Message),
      });
      const contactsView = ViewModel.make({
        query: contactsQuery,
        jsonSchema: JsonSchema.toJsonSchema(Person.Person),
      });
      const organizationsView = ViewModel.make({
        query: organizationsQuery,
        jsonSchema: JsonSchema.toJsonSchema(Organization.Organization),
      });
      const notesView = ViewModel.make({
        query: notesQuery,
        jsonSchema: JsonSchema.toJsonSchema(Markdown.Document),
      });

      const project = space.db.add(
        Pipeline.make({
          name: 'Investor Research',
          columns: [
            {
              name: 'Mailbox',
              view: Ref.make(mailboxView),
              order: [],
            },
            {
              name: 'Contacts',
              view: Ref.make(contactsView),
              order: [],
            },
            {
              name: 'Organizations',
              view: Ref.make(organizationsView),
              order: [],
            },
            {
              name: 'Notes',
              view: Ref.make(notesView),
              order: [],
            },
          ],
        }),
      );
      StoryHarness.addToRootCollection(space, [project]);

      return [
        [Cell.article(project)],
        [
          {
            type: AppSurface.Article,
            data: { subject: `${RoutinePlugin.meta.profile.key}.space-settings-automation` },
          },
          StoryRole.Invocations,
        ],
      ];
    },
    skills: [],
  }),
};

/**
 * CRM chat over a Gmail-synced mailbox seeded from `mock-inbox.dx.json`.
 * Pick the suggestion above the prompt to research the contacts in the recent mail.
 */
export const WithCRM: Story = {
  decorators: createDecorators({
    importSnapshot: loadMockInbox,
    lazyPlugins: async () => {
      const [CrmPlugin, InboxPlugin, MarkdownPlugin, SpacePlugin, TablePlugin] = await Promise.all([
        import('@dxos/plugin-crm/CrmPlugin'),
        import('@dxos/plugin-inbox/InboxPlugin'),
        import('@dxos/plugin-markdown/MarkdownPlugin'),
        // Registers the object-verb handlers behind the Database skill.
        import('@dxos/plugin-space/SpacePlugin'),
        import('@dxos/plugin-table/TablePlugin'),
      ]);
      return {
        plugins: [
          CrmPlugin.make(),
          InboxPlugin.make(),
          MarkdownPlugin.make(),
          SpacePlugin.make({}),
          TablePlugin.make(),
        ],
      };
    },
    types: [
      AccessToken.AccessToken,
      Feed.Feed,
      Instructions.Instructions,
      Mailbox.Mailbox,
      Message.Message,
      Organization.Organization,
      Person.Person,
      ProfileOf.ProfileOf,
      Routine.Routine,
      Tag.Tag,
      Trigger.Trigger,
    ],
    onInit: async ({ space }) => {
      // The snapshot normally provides a mailbox; fall back to an empty one so the object-bound
      // cells always have a subject to render.
      const [existing] = await space.db.query(Filter.type(Mailbox.Mailbox)).run();
      const mailbox = existing ?? space.db.add(Mailbox.make({ name: 'Mailbox' }));
      return [
        [{ type: StoryRole.Chat, data: { suggestions: CRM_REQUESTS } satisfies ChatModuleData }],
        [Cell.article(mailbox)],
        [AppSurface.deckCompanion('trace')],
        [StoryRole.Database],
      ];
    },
    onChatCreated: async ({ db, binder }) => {
      const mailboxes = await db.query(Filter.type(Mailbox.Mailbox)).run();
      const mailbox = mailboxes[0];
      if (mailbox) {
        await binder.bind({ objects: [Ref.make(mailbox)] });
      }
    },
    skills: [
      AssistantSkill.key,
      CrmSkill.key,
      DatabaseSkill.key,
      ChatContextSkill.key,
      InboxSkill.key,
      MarkdownSkill.key,
      WebSearchSkill.key,
    ],
  }),
};
