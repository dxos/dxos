//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';

import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Query, Type, View } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { useSpaces } from '@dxos/react-client/echo';
import { withMosaic } from '@dxos/react-ui-mosaic/testing';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { ViewModel } from '@dxos/schema';
import { type ValueGenerator, createObjectFactory, createRelationFactory } from '@dxos/schema/testing';
import { HasConnection, HasRelationship, Organization, Person, Pipeline } from '@dxos/types';

import { translations } from '#translations';
import { Graph } from '#types';

import { ExplorerArticle, type ExplorerArticleView } from './ExplorerArticle.tsx';

const generator = random as any as ValueGenerator;

random.seed(7);

const TYPES = [
  Graph.Graph,
  HasConnection.HasConnection,
  HasRelationship.HasRelationship,
  Organization.Organization,
  Person.Person,
  Pipeline.Pipeline,
  View.View,
];

type StoryArgs = { variant: ExplorerArticleView };

const DefaultStory = ({ variant }: StoryArgs) => {
  const [space] = useSpaces();
  const [graph] = useQuery(space?.db, Filter.type(Graph.Graph));
  if (!space || !graph) {
    return <Loading data={{ space: !!space, graph: !!graph }} />;
  }

  return (
    <ExplorerArticle role={AppSurface.Article.role} subject={graph as any} attendableId={graph.id} variant={variant} />
  );
};

const meta: Meta<StoryArgs> = {
  title: 'plugins/plugin-explorer/containers/ExplorerArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withMosaic(),
    withPluginManager({
      // The schema view shows the types that plugins contribute, which those given to the client alone are not.
      capabilities: [Capability.contribute(AppCapabilities.Schema, TYPES)],
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: TYPES,
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              yield* Effect.promise(() =>
                createObjectFactory(
                  defaultSpace.db,
                  generator,
                )([
                  { type: Organization.Organization, count: 20 },
                  { type: Person.Person, count: 30 },
                  { type: Pipeline.Pipeline, count: 10 },
                ]),
              );
              // Denser HasRelationship graph so the plexus variant shows multiple relation
              // groups (organization ref + relationships) fanning out from a focused person.
              yield* Effect.promise(() =>
                createRelationFactory(
                  defaultSpace.db,
                  generator,
                )([
                  { type: HasRelationship.HasRelationship, count: 40, data: { kind: 'friend' } },
                  { type: HasConnection.HasConnection, count: 20, data: { kind: 'vendor' } },
                ]),
              );

              const { view } = yield* Effect.promise(() =>
                ViewModel.makeFromDatabase({
                  db: defaultSpace.db,
                  typename: Type.getTypename(Graph.Graph),
                }),
              );

              const graph = defaultSpace.db.add(
                Graph.make({
                  name: 'Root',
                  view,
                  query: {
                    ast: Query.select(Filter.everything()).ast,
                  },
                }),
              );

              yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
              return graph;
            }),
        }),
        PreviewPlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Force: Story = {
  args: {
    variant: 'force',
  },
};

export const Cluster: Story = {
  args: {
    variant: 'cluster',
  },
};

export const Bundle: Story = {
  args: {
    variant: 'bundle',
  },
};

export const Plexus: Story = {
  args: {
    variant: 'plexus',
  },
};

export const Lattice: Story = {
  args: {
    variant: 'lattice',
  },
};

export const Swarm: Story = {
  args: {
    variant: 'swarm',
  },
};

export const Hypercube: Story = {
  args: {
    variant: 'hypercube',
  },
};

export const Schema: Story = {
  args: {
    variant: 'schema',
  },
};

export const Browser: Story = {
  args: {
    variant: 'browser',
  },
};
