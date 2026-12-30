//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React, { type ReactNode, useEffect } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import { ViewStateProvider } from '@dxos/react-ui-attention';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { createObjectFactory } from '@dxos/schema/testing';
import { Organization, Person } from '@dxos/types';

import { useExplorerViewState } from '#hooks';
import { translations } from '#translations';

import { ObjectCompanion } from '../ObjectCompanion/ObjectCompanion.tsx';
import { SchemaCompanion } from '../SchemaCompanion/SchemaCompanion.tsx';
import { SpaceExplorerArticle } from '../SpaceExplorerArticle/SpaceExplorerArticle.tsx';

random.seed(7);

const TYPES = [Organization.Organization, Person.Person];

type StoryProps = {
  /** Which browser the pane beside the plank holds. */
  companion: 'schema' | 'objects';
  /** The view the plank opens on, which is the other browser. */
  view: 'schema' | 'browser';
};

/** A plank and the pane beside it, as wide as the deck makes a companion. */
const Deck = ({ plank, pane }: { plank: ReactNode; pane: ReactNode }) => (
  <div className='flex dx-fill'>
    <div className='min-w-0 grow' data-testid='story.plank'>
      {plank}
    </div>
    <div className='w-96 shrink-0 border-s border-separator' data-testid='story.companion'>
      {pane}
    </div>
  </div>
);

/** Puts the plank on a view, as the viewer would have before the pane was opened. */
const InitialView = ({ id, view }: { id: string; view: StoryProps['view'] }) => {
  const [, updateView] = useExplorerViewState(id);
  useEffect(() => updateView((state) => ({ ...state, view })), [id, view]);
  return null;
};

/** The explorer of a space with one browser beside it; both read the place they are at under the same id. */
const ExplorerStory = ({ companion, view }: StoryProps) => {
  const [space] = useSpaces();
  if (!space) {
    return <Loading data={{ space: !!space }} />;
  }

  const Companion = companion === 'schema' ? SchemaCompanion : ObjectCompanion;
  return (
    <ViewStateProvider>
      <InitialView id={space.id} view={view} />
      <Deck
        plank={<SpaceExplorerArticle role={AppSurface.Article.role} attendableId={space.id} db={space.db} />}
        pane={<Companion attendableId={space.id} db={space.db} />}
      />
    </ViewStateProvider>
  );
};

/** Both browsers beside an object, which is what any plank that shows one gets. */
const ObjectStory = () => {
  const [space] = useSpaces();
  const [subject] = useQuery(space?.db, Filter.type(Person.Person));
  if (!space || !subject) {
    return <Loading data={{ space: !!space, subject: !!subject }} />;
  }

  return (
    <ViewStateProvider>
      <div className='flex dx-fill justify-center gap-4'>
        <div className='w-96 border-x border-separator' data-testid='story.schema'>
          <SchemaCompanion attendableId={subject.id} subject={subject} />
        </div>
        <div className='w-96 border-x border-separator' data-testid='story.objects'>
          <ObjectCompanion attendableId={subject.id} subject={subject} />
        </div>
      </div>
    </ViewStateProvider>
  );
};

const meta: Meta<StoryProps> = {
  title: 'plugins/plugin-explorer/containers/Companions',
  render: ExplorerStory,
  decorators: [
    withTheme(),
    withLayout({ layout: 'fullscreen' }),
    withPluginManager({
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
                  random,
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

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 20_000 };

/** Beside an object: the schema opens on the object's type and the cards on the object. */
export const BesideObject: Story = {
  render: ObjectStory,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const schema = within(await canvas.findByTestId('story.schema', undefined, LOAD));
    const column = await schema.findByTestId('schema-browser.column', undefined, LOAD);
    await waitFor(() => expect(column).toHaveAttribute('data-focus', 'org.dxos.type.person'), LOAD);
    const objects = within(canvas.getByTestId('story.objects'));
    await waitFor(() => expect(objects.getAllByTestId('hypercube.node').length).toBeGreaterThan(0), LOAD);
    // Nothing is in the plank to change places with.
    await expect(canvas.queryByTestId('explorer.swap')).toBeNull();
  },
};

/** The schema in the plank and the objects beside it; a type chosen in the plank is the one the pane lists. */
export const ObjectsBeside: Story = {
  args: { companion: 'objects', view: 'schema' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const plank = within(await canvas.findByTestId('story.plank', undefined, LOAD));
    const pane = within(canvas.getByTestId('story.companion'));
    await pane.findByTestId('object-browser.position', undefined, LOAD);
    await expect(pane.getAllByTestId('object-browser.column')).toHaveLength(1);

    // The canvas draws a box anew when the drawing changes, so a box is looked up each time and not held.
    for (const [typename, label] of [
      ['org.dxos.type.person', 'Person'],
      ['org.dxos.type.organization', 'Organization'],
    ]) {
      const box = await waitFor(() => {
        const box = canvasElement.querySelector<HTMLElement>(`[data-typename="${typename}"]`);
        invariant(box, `no box for ${typename}`);
        return box;
      }, LOAD);
      await userEvent.click(box);
      await waitFor(() => expect(pane.getByTestId('object-browser.type')).toHaveTextContent(label), LOAD);
    }

    // Swap puts the objects in the plank, where the schema was.
    await userEvent.click(pane.getByTestId('explorer.swap'));
    await plank.findByTestId('object-browser', undefined, LOAD);
  },
};

/** The objects in the plank and the schema beside it, which is what Swap makes of the story above. */
export const SchemaBeside: Story = {
  args: { companion: 'schema', view: 'browser' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const plank = within(await canvas.findByTestId('story.plank', undefined, LOAD));
    const pane = within(canvas.getByTestId('story.companion'));
    await plank.findByTestId('object-browser', undefined, LOAD);
    const column = await pane.findByTestId('schema-browser.column', undefined, LOAD);
    await waitFor(() => expect(pane.getAllByTestId('schema-browser.neighbor').length).toBeGreaterThan(0), LOAD);

    // Stepping to a type beside the one in the middle puts that type in the middle, and the plank lists its objects.
    const before = column.getAttribute('data-focus');
    await userEvent.click(pane.getAllByTestId('schema-browser.neighbor')[0]);
    await waitFor(() => expect(column.getAttribute('data-focus')).not.toBe(before));

    // Swap puts the schema in the plank, where the objects were.
    await userEvent.click(pane.getByTestId('explorer.swap'));
    await waitFor(() => expect(plank.queryByTestId('object-browser')).toBeNull(), LOAD);
    await plank.findByTestId('explorer.schema-detailed', undefined, LOAD);
  },
};
