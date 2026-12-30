//
// Copyright 2023 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Hooks from '@dxos/app-framework/Hooks';
import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, Obj, View } from '@dxos/echo';
import * as SelectionModel from '@dxos/graph/SelectionModel';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { useSpaces } from '@dxos/react-client/echo';
import { type GraphProps } from '@dxos/react-ui-graph';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { type SpaceGraphEdge, SpaceGraphModel, type SpaceGraphNode } from '@dxos/schema';
import { type ValueGenerator, createObjectFactory, createRelationFactory } from '@dxos/schema/testing';
import { HasRelationship, Organization, Person, Pipeline } from '@dxos/types';
import { DxAnchorActivate } from '@dxos/ui-types';

import { ForceGraph } from './ForceGraph.tsx';

const generator = random as any as ValueGenerator;

random.seed(1);

/** The graph of the story's space, read with the registry of the story's plugin manager. */
const useStoryModel = (db: Database.Database | undefined): SpaceGraphModel | undefined => {
  const registry = Hooks.useCapability(Capabilities.AtomRegistry);
  const [model, setModel] = useState<SpaceGraphModel>();
  useEffect(() => {
    if (!db) {
      return;
    }
    const next = new SpaceGraphModel({ registry });
    void next.open(db);
    setModel(next);
    return () => {
      setModel(undefined);
      void next.close();
    };
  }, [db, registry]);

  return model;
};

const DefaultStory = () => {
  const [space] = useSpaces();
  const model = useStoryModel(space?.db);

  const selection = useMemo(() => new SelectionModel.SelectionModel({ mode: 'single' }), []);

  const handleInspect = useCallback<NonNullable<GraphProps<SpaceGraphNode, SpaceGraphEdge>['onInspect']>>(
    (node, event) => {
      // `null` node = pointerleave (no preview to open).
      if (!node) {
        return;
      }
      const obj = node.data?.data?.object;
      if (!obj) {
        return;
      }
      const uri = Obj.getURI(obj);
      if (!uri) {
        return;
      }
      const target = event.target as HTMLElement;
      target.dispatchEvent(
        new DxAnchorActivate({
          eid: uri,
          label: Obj.getLabel(obj) ?? uri,
          trigger: target,
          kind: 'card',
        }),
      );
    },
    [],
  );

  if (!space || !model) {
    return <Loading data={{ space: !!space, model: !!model }} />;
  }

  return <ForceGraph model={model} selection={selection} onInspect={handleInspect} />;
};

const meta = {
  title: 'ui/react-ui-explorer/ForceGraph',
  component: ForceGraph,
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: [
            View.View,
            HasRelationship.HasRelationship,
            Organization.Organization,
            Pipeline.Pipeline,
            Person.Person,
          ],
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
              yield* Effect.promise(() =>
                createRelationFactory(
                  defaultSpace.db,
                  generator,
                )([{ type: HasRelationship.HasRelationship, count: 20, data: { kind: 'friend' } }]),
              );
              yield* Effect.promise(() => defaultSpace.db.flush({ indexes: true }));
            }),
        }),
        PreviewPlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof ForceGraph>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
