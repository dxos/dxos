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
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { type ValueGenerator, createObjectFactory } from '@dxos/schema/testing';
import { Organization, Person } from '@dxos/types';

import { translations } from '#translations';

import { SpaceExplorerArticle } from './SpaceExplorerArticle.tsx';

const generator = random as any as ValueGenerator;

random.seed(7);

const TYPES = [Organization.Organization, Person.Person];

const DefaultStory = () => {
  const [space] = useSpaces();
  if (!space) {
    return <Loading data={{ space: !!space }} />;
  }

  return <SpaceExplorerArticle role={AppSurface.Article.role} attendableId={space.id} db={space.db} />;
};

const meta: Meta = {
  title: 'plugins/plugin-explorer/containers/SpaceExplorerArticle',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      // The ontology view shows the types that plugins contribute, which those given to the client alone are not.
      capabilities: [Capability.contribute(AppCapabilities.Schema, TYPES)],
      plugins: [
        ...CorePlugins.make(),
        StorybookPlugin.make({}),
        ClientPlugin.make({
          types: TYPES,
          // The space holds no Graph: the article makes its own.
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              const { defaultSpace } = yield* initializeIdentity(client);
              yield* Effect.promise(() =>
                createObjectFactory(
                  defaultSpace.db,
                  generator,
                )([
                  { type: Organization.Organization, count: 8 },
                  { type: Person.Person, count: 12 },
                ]),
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
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
