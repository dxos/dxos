//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import { useSpaces } from '@dxos/react-client/echo';
import { withAttention } from '@dxos/react-ui-attention/testing';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';

import * as AutocuePlugin from '#meta';
import { translations } from '#translations';
import { Demo } from '#types';

import { FIXTURE_BUNDLE_URL } from '../../testing/index.ts';
import { AutocueCompanion } from '../AutocueCompanion/AutocueCompanion.tsx';
import { AutocueArticle } from './AutocueArticle.tsx';

const DefaultStory = () => {
  const [space] = useSpaces();
  const [demo] = useQuery(space?.db, Filter.type(Demo.Demo));
  if (!demo) {
    return <Loading />;
  }

  // The plank and its Chapters companion, as Composer's deck lays them out.
  return (
    <div className='grid h-full w-full grid-cols-[minmax(0,1fr)_24rem] divide-x divide-separator'>
      <AutocueArticle role='article' subject={demo} attendableId='story' />
      <AutocueCompanion role='article' subject={demo} attendableId='story' view='chapters' />
    </div>
  );
};

const meta = {
  title: 'plugins/plugin-autocue/containers/AutocueArticle',
  render: DefaultStory,
  decorators: [
    // The plank the article sits in, attended, as Composer's would be: the player's tabs follow it.
    withAttention('story'),
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [Demo.Demo],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              space.db.add(Demo.make({ name: 'Chess', url: FIXTURE_BUNDLE_URL }));
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
        AutocuePlugin.make(),
      ],
    }),
  ],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};
