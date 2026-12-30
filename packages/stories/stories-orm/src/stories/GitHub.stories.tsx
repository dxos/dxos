//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import type * as Effect from 'effect/Effect';
import React, { useCallback, useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { Obj, Ref, Tag, Type } from '@dxos/echo';
import { type GitHubSize, makeGitHubService } from '@dxos/echo-orm/testing';
import { AccessToken, Connection } from '@dxos/link';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { translations as explorerTranslations } from '@dxos/plugin-explorer/translations';
import * as GitHubMount from '@dxos/plugin-github/GitHubMount';
import * as GitHubPlugin from '@dxos/plugin-github/GitHubPlugin';
import { translations as gitHubTranslations } from '@dxos/plugin-github/translations';
import * as OrmCapabilities from '@dxos/plugin-orm/OrmCapabilities';
import * as OrmPlugin from '@dxos/plugin-orm/OrmPlugin';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { withClientProvider } from '@dxos/react-client/testing';
import { createDatabaseSource } from '@dxos/react-ui-explorer';
import { SourceLayout } from '@dxos/react-ui-explorer/testing';
import { translations as formTranslations } from '@dxos/react-ui-form/translations';
import { translations as searchTranslations } from '@dxos/react-ui-search/translations';
import * as Button from '@dxos/react-ui/Button';
import * as Input from '@dxos/react-ui/Input';
import * as Layout from '@dxos/react-ui/Layout';
import { Loading, withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';
import { TagIndex } from '@dxos/schema';
import { Event, Issue, Organization, Person, Repo } from '@dxos/types';

import { StatusRow } from '../components/OrmBrowser/index.ts';
import { ConnectionsPanel, type GraphqlExample, gitHub, useGraphqlTab } from '../testing/index.ts';
import {
  COLUMN_TIMEOUT,
  type LatencyArgs,
  LatencyStatus,
  type SchemaSource,
  SchemaStory,
  Status,
  drive,
  formatCount,
  openColumns,
  useScoped,
} from './common.tsx';

/** As many as GitHub sends in one answer. */
const GITHUB_LIMIT = 100;

/** What GraphQL asks of GitHub through the mount: a filter and an order are a search, and each nested list one more. */
const GRAPHQL_EXAMPLES: GraphqlExample[] = [
  {
    label: 'Search',
    query:
      '# A filter and an order are one GitHub search.\n{\n  repo(\n    where: { language: { eq: "TypeScript" }, stars: { gte: 100 } }\n    orderBy: [{ field: stars, direction: DESC }]\n    limit: 5\n  ) {\n    owner\n    name\n    stars\n  }\n}',
  },
  {
    label: 'Reference',
    query:
      '# Each issue with the repository its reference points at.\n{\n  issue(where: { state: { eq: "open" } }, limit: 5) {\n    number\n    title\n    repository {\n      name\n      stars\n    }\n  }\n}',
  },
  {
    label: 'Nested',
    query:
      '# The other way: the open issues of each repository, and who opened them.\n{\n  repo(where: { language: { eq: "TypeScript" } }, limit: 3) {\n    owner\n    name\n    organization {\n      name\n    }\n    issueByRepository(where: { state: { eq: "open" } }, limit: 2) {\n      number\n      title\n      issueAuthor {\n        target {\n          nickname\n        }\n      }\n    }\n  }\n}',
  },
];

/** Browses repositories, issues, pull requests, users and organizations of a GitHub in the page, in the same columns. */
const GitHubColumnsStory = ({ orgs, users, repositories, issues, latency }: GitHubSize & LatencyArgs) => {
  const [space] = useSpaces();
  const open = useMemo(
    () =>
      space &&
      openColumns(space, gitHub({ orgs, users, repositories, issues }), {
        mounted: [GitHubMount.mount],
        types: GitHubMount.types,
        latency,
      }),
    [space, orgs, users, repositories, issues, latency],
  );
  const { value: source, error } = useScoped(open);
  const tabs = useGraphqlTab(space?.db, GitHubMount.types, GRAPHQL_EXAMPLES);
  if (!source) {
    return <Status error={error} progress='Opening GitHub…' />;
  }

  return (
    <SourceLayout
      source={source}
      types={GitHubMount.types}
      typename={REPO}
      limit={GITHUB_LIMIT}
      tabs={tabs}
      status={
        <StatusRow data-testid='orm.fixture'>
          <LatencyStatus latency={latency} /> · A web API with the query syntax of GitHub, answered in this page:{' '}
          {formatCount(orgs)} organizations, {formatCount(users)} users, {formatCount(repositories)} repositories and{' '}
          {formatCount(issues)} issues and pull requests.
        </StatusRow>
      }
    />
  );
};

/** Rows of the GitHub in the page, which takes the requests of the public service and uses no network. */
const GITHUB_PLUGIN_FIXTURE = { orgs: 6, users: 40, repositories: 120, issues: 1_500 };

/** Names no account: the service of the page answers to it alone, which shows the mount sends it. */
const PLACEHOLDER_TOKEN = 'not-a-real-token';

/**
 * The space's connections beside plugin-explorer's views of it: adding a GitHub connection mounts GitHub into the
 * space, and deleting it takes GitHub out.
 */
type GitHubPluginStoryProps = {
  /** What the connection holds: the placeholder of the service in the page, or a token of the public one. */
  token: string;
  /** Set for the public service, which counts searches. */
  searchDebounceMs?: number;
};

const GitHubPluginStory = ({ token, searchDebounceMs }: GitHubPluginStoryProps) => {
  const [space] = useSpaces();
  const mounted = Hooks.useOptionalAtomCapability(OrmCapabilities.Mounted) ?? [];
  const db = space?.db;
  const source = useMemo(() => db && createDatabaseSource(db, GitHubMount.types), [db]);
  // The Connections settings add the same objects after an OAuth flow.
  const handleAdd = useCallback(() => {
    const accessToken = Obj.make(AccessToken.AccessToken, { source: 'github.com', token });
    db?.add(
      Obj.make(Connection.Connection, {
        name: 'GitHub',
        connectorId: GitHubMount.CONNECTOR_ID,
        accessToken: Ref.make(accessToken),
      }),
    );
  }, [db, token]);
  const tabs = useGraphqlTab(db, GitHubMount.types, GRAPHQL_EXAMPLES);
  if (!space || !db || !source) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <SourceLayout
      source={source}
      types={GitHubMount.types}
      typename={REPO}
      limit={GITHUB_LIMIT}
      searchDebounceMs={searchDebounceMs}
      tabs={tabs}
      aside={
        <ConnectionsPanel
          db={db}
          connectorId={GitHubMount.CONNECTOR_ID}
          mounted={mounted.some(({ spaceId }) => spaceId === space.id)}
          onAdd={handleAdd}
          data-testid='github.mounted'
        />
      }
    />
  );
};
/** Read from the server's environment, so the token is in no story argument, no URL and no file of the repository. */
const GITHUB_TOKEN = import.meta.env.VITE_GITHUB_TOKEN || undefined;

/** Long enough that typing a word costs the public service, which allows thirty searches a minute, one of them. */
const LIVE_DEBOUNCE_MS = 500;

type TokenPromptProps = { onSubmit: (token: string) => void };

/** Asks for a token the server's environment did not give; the page holds it until it reloads and keeps it nowhere. */
const TokenPrompt = ({ onSubmit }: TokenPromptProps) => {
  const [draft, setDraft] = useState('');
  const token = draft.trim();
  return (
    <Layout.Flex center classNames='size-full'>
      <form
        className='flex w-96 flex-col gap-2'
        onSubmit={(event) => {
          event.preventDefault();
          if (token) {
            onSubmit(token);
          }
        }}
      >
        <p className='text-fg-muted'>
          A GitHub token, to read the public GitHub. Starting Storybook with VITE_GITHUB_TOKEN set skips this.
        </p>
        <Input.Password
          aria-label='GitHub token'
          placeholder='GitHub token'
          ignorePasswordManagers
          autoFocus
          value={draft}
          onValueChange={setDraft}
          data-testid='github.token'
        />
        <Button.Root type='submit' disabled={!token}>
          Connect
        </Button.Root>
      </form>
    </Layout.Flex>
  );
};

/** The same connection over the public GitHub, which answers the unfiltered lists to a token alone. */
const GitHubLiveStory = () => {
  const [token, setToken] = useState(GITHUB_TOKEN);
  if (!token) {
    return <TokenPrompt onSubmit={setToken} />;
  }

  return <GitHubPluginStory token={token} searchDebounceMs={LIVE_DEBOUNCE_MS} />;
};

/** The plugins of a space that mounts GitHub from its connection; `fetch` stands in for the network when given. */
const withGitHubPlugins = (fetch?: (request: Request) => Promise<Response>) =>
  withPluginManager({
    plugins: [
      ...CorePlugins.make(),
      StorybookPlugin.make({}),
      ClientPlugin.make({
        types: [...GitHubMount.types, Connection.Connection, AccessToken.AccessToken, Tag.Tag, TagIndex.TagIndex],
        onClientInitialized: ({ client }) => initializeIdentity(client),
      }),
      GitHubPlugin.make({ fetch }),
      OrmPlugin.make(),
    ],
  });

const REPO = Type.getTypename(Repo.Repo);
const ISSUE = Type.getTypename(Issue.Issue);

/** The GitHub in the page, small: the schema shows types and no rows. */
const SCHEMA_SOURCE: SchemaSource<Effect.Error<ReturnType<typeof gitHub>>> = {
  mounts: [GitHubMount.mount],
  types: GitHubMount.types,
  connect: gitHub({ orgs: 2, users: 10, repositories: 10, issues: 100 }),
};

const meta = {
  title: 'stories/stories-orm/GitHub',
  render: GitHubColumnsStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withRegistry],
  parameters: {
    layout: 'fullscreen',
    translations: [...searchTranslations, ...formTranslations, ...explorerTranslations],
  },
  argTypes: {
    latency: { control: { type: 'range', min: 0, max: 2_000, step: 50 } },
  },
} satisfies Meta<GitHubSize & LatencyArgs>;

export default meta;

type Story = StoryObj<GitHubSize & LatencyArgs>;

/** The schema and the column browser over a GitHub in the page, with nothing driving them. */
export const Default: Story = {
  args: { orgs: 6, users: 40, repositories: 120, issues: 1_500, latency: 250 },
  decorators: [withClientProvider({ types: GitHubMount.types, createIdentity: true, createSpace: true })],
};

/** The same columns, followed: a repository of the account, its issues, and the repository again. */
export const Browser: Story = {
  ...Default,
  play: async ({ canvasElement }) => {
    const { findCard, pick, clickRef } = drive(canvasElement);
    await userEvent.click(await findCard(0, `type:${REPO}`, 'Repo'));
    await pick(1, /Issue via Repository/);
    await clickRef(await findCard(1, `incoming:${ISSUE}#repository`, 'Issue'), 'repository');
    await findCard(2, 'ref:repository', 'Repo');
  },
};

/** The same GitHub asked in GraphQL: the first example runs as the view opens, and its answer is a tree. */
export const Graphql: Story = {
  ...Default,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('source-layout.tab.graphql', undefined, COLUMN_TIMEOUT));
    const result = await canvas.findByTestId('graphql-view.result', undefined, COLUMN_TIMEOUT);
    await waitFor(() => expect(result).toHaveTextContent('"stars"'), COLUMN_TIMEOUT);
    await expect(canvas.getByTestId('graphql-view.status')).toHaveTextContent(/\d+ ms/);
  },
};

/**
 * The types of a space as a diagram, before and after GitHub is mounted into it. A badge names the mount that feeds a
 * type, whether the space had the type already or the mount brought it.
 */
export const Schema: StoryObj = {
  render: () => <SchemaStory source={SCHEMA_SOURCE} />,
  decorators: [
    withClientProvider({
      types: [Organization.Organization, Person.Person, Event.Event, Repo.Repo],
      createIdentity: true,
      createSpace: true,
    }),
  ],
};

/** A connection attaches the mount and deleting it detaches it, over a recorded GitHub in the page. */
export const Plugin: StoryObj = {
  render: () => <GitHubPluginStory token={PLACEHOLDER_TOKEN} />,
  decorators: [withGitHubPlugins(makeGitHubService(GITHUB_PLUGIN_FIXTURE, { token: PLACEHOLDER_TOKEN }).fetch)],
  parameters: {
    translations: [...gitHubTranslations, ...explorerTranslations],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const { findCard } = drive(canvasElement);
    const cards = () => canvasElement.querySelectorAll('[data-testid="object-card"]');
    const status = await canvas.findByTestId('github.mounted', undefined, COLUMN_TIMEOUT);
    await expect(status).toHaveTextContent('Not mounted');
    await expect(cards()).toHaveLength(0);

    await userEvent.click(await canvas.findByRole('button', { name: 'Add connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Mounted into the space'), COLUMN_TIMEOUT);
    // The first column is the repositories of the account, which the service answers only to the token.
    await userEvent.click(await findCard(0, `type:${REPO}`, 'Repo'));
    // A repository's owner is a row of GitHub too, which the browser reads by its address.
    await waitFor(() => expect(canvas.getAllByTestId('object-browser.column')).toHaveLength(2));

    // A type's box of the schema opens the browser at that type.
    await userEvent.click(canvas.getByTestId('source-layout.tab.schema'));
    const buttons = await canvas.findAllByTestId('schema-browser.browse', undefined, COLUMN_TIMEOUT);
    const [issue] = buttons.filter((button) => button.closest(`[data-typename="${ISSUE}"]`));
    await userEvent.click(issue);
    await expect(canvas.getByTestId('source-layout.tab.browser')).toHaveAttribute('aria-selected', 'true');
    await findCard(0, `type:${ISSUE}`, 'Issue');

    await userEvent.click(await canvas.findByRole('button', { name: 'Delete connection' }));
    await waitFor(() => expect(status).toHaveTextContent('Not mounted'), COLUMN_TIMEOUT);
    await waitFor(() => expect(cards()).toHaveLength(0), COLUMN_TIMEOUT);
  },
};

/**
 * The same connection over the public GitHub, with the token of the server's environment or one typed into the page;
 * out of the test runs, which must not depend on the network nor hold a token.
 */
export const Live: StoryObj = {
  tags: ['!test'],
  render: GitHubLiveStory,
  decorators: [withGitHubPlugins()],
  parameters: {
    translations: [...gitHubTranslations, ...explorerTranslations],
  },
};
