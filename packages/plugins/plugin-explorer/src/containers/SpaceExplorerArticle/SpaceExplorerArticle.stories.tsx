//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';
import React from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as Capability from '@dxos/app-framework/Capability';
import { withPluginManager } from '@dxos/app-framework/testing';
import * as AppCapabilities from '@dxos/app-toolkit/AppCapabilities';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';
import { DXN, Ref, Type } from '@dxos/echo';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { random } from '@dxos/random';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withLayout, withTheme } from '@dxos/react-ui/testing';
import { createObjectFactory } from '@dxos/schema/testing';
import { Organization, Person } from '@dxos/types';

import { translations } from '#translations';

import { SpaceExplorerArticle } from './SpaceExplorerArticle.tsx';

random.seed(7);

const TYPES = [Organization.Organization, Person.Person];

const FindPeople = Operation.make({
  meta: {
    key: DXN.make('org.example.operation.findPeople'),
    name: 'Find people',
    description: 'Lists the people of an organization.',
  },
  input: Schema.Struct({ organization: Ref.Ref(Organization.Organization) }),
  output: Schema.Struct({ people: Schema.Array(Type.getSchema(Person.Person)) }),
});

const Ping = Operation.make({
  meta: { key: DXN.make('org.example.operation.ping'), name: 'Ping' },
  input: Schema.Void,
  output: Schema.String,
});

const OPERATIONS = OperationHandlerSet.make(
  FindPeople.pipe(Operation.withHandler(() => Effect.succeed({ people: [] }))),
  Ping.pipe(Operation.withHandler(() => Effect.succeed('pong'))),
);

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
      capabilities: [
        Capability.contribute(AppCapabilities.Schema, TYPES),
        Capability.contribute(Capabilities.OperationHandler, OPERATIONS),
      ],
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

export const Default: Story = {};

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 20_000 };

/** Choosing a type lists the operations that take or give it, and Home shows the whole diagram again. */
export const Operations: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // A type gets its box once the space has objects of it, so the boxes do not all come at once.
    const person = await waitFor(() => {
      const box = canvasElement.querySelector<HTMLElement>('[data-typename="org.dxos.type.person"]');
      invariant(box, 'no box for the person type');
      return box;
    }, LOAD);
    await userEvent.click(person);
    const items = await canvas.findAllByTestId('operation-list.item', undefined, LOAD);
    await expect(items).toHaveLength(1);
    await expect(items[0]).toHaveTextContent('Find people');
    await expect(items[0]).toHaveTextContent('(organization: Ref<Organization>) → { people: Person[] }');
    // The list narrows the canvas, and the box chosen is framed at the centre of what is left of it.
    const surface = person.closest('.dx-base-surface');
    invariant(surface, 'no surface round the diagram');
    await waitFor(async () => {
      const box = person.getBoundingClientRect();
      const centre =
        (surface.getBoundingClientRect().left + canvas.getByTestId('operation-list').getBoundingClientRect().left) / 2;
      await expect(Math.abs(box.left + box.width / 2 - centre)).toBeLessThanOrEqual(2);
    });

    await userEvent.click(canvas.getByTestId('explorer.home'));
    await waitFor(() => expect(canvas.queryByTestId('operation-list')).toBeNull());
  },
};

/** An arrow key moves the selection to the box that lies that way, and stays where none does. */
export const Keyboard: Story = {
  play: async ({ canvasElement }) => {
    const boxOf = (typename: string) => {
      const box = canvasElement.querySelector<HTMLElement>(`[data-typename="${typename}"]`);
      invariant(box, `no box for ${typename}`);
      return box;
    };
    await waitFor(() => boxOf('org.dxos.type.organization'), LOAD);
    const person = await waitFor(() => boxOf('org.dxos.type.person'), LOAD);
    await userEvent.click(person);
    await waitFor(() => expect(person).toHaveFocus());

    // Whichever side the layout put the other box on is the side the key is for.
    const toOrganization =
      boxOf('org.dxos.type.organization').getBoundingClientRect().x > person.getBoundingClientRect().x
        ? '{ArrowRight}'
        : '{ArrowLeft}';
    await userEvent.keyboard(toOrganization);
    await waitFor(() => expect(boxOf('org.dxos.type.organization')).toHaveFocus());
    await userEvent.keyboard(toOrganization);
    await expect(boxOf('org.dxos.type.organization')).toHaveFocus();
    await userEvent.keyboard('{ArrowUp}');
    await expect(boxOf('org.dxos.type.organization')).toHaveFocus();
  },
};

/** The toggle switches the boxes between listing their fields and not; the story's few types list them at first. */
export const Fields: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fields = () => canvasElement.querySelectorAll('[data-testid="schema-diagram.field"]').length;
    await waitFor(() => expect(fields()).toBeGreaterThan(0), LOAD);
    const toggle = canvas.getByTestId('explorer.schema-detailed');
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'));

    await userEvent.click(toggle);
    await waitFor(() => expect(fields()).toBe(0));
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.getAllByTestId('schema-diagram.typename').length).toBeGreaterThan(0);

    await userEvent.click(toggle);
    await waitFor(() => expect(fields()).toBeGreaterThan(0));
  },
};

/** Searching the types dims the boxes that are not found, and Home clears the search. */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // The canvas draws a box anew when the drawing changes, so a box is looked up each time and not held.
    const matchOf = (typename: string) =>
      canvasElement.querySelector<HTMLElement>(`[data-typename="${typename}"]`)?.getAttribute('data-match');
    await waitFor(() => expect(matchOf('org.dxos.type.person')).toBeNull(), LOAD);
    await waitFor(() => expect(matchOf('org.dxos.type.organization')).toBeNull(), LOAD);

    const placeOf = (typename: string) => {
      const box = canvasElement.querySelector(`[data-typename="${typename}"]`);
      invariant(box, `no box for ${typename}`);
      const { x, y, width } = box.getBoundingClientRect();
      return [Math.round(x), Math.round(y), Math.round(width)].join(' ');
    };
    // The camera moves over several frames, so a place counts once it has held for a while.
    const settle = async () => {
      let place = placeOf('org.dxos.type.organization');
      for (let held = 0; held < 6;) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        const next = placeOf('org.dxos.type.organization');
        held = next === place ? held + 1 : 0;
        place = next;
      }
      return place;
    };
    const opened = await settle();

    // The test id is on the field, which holds the input beside its icon.
    const input = within(canvas.getByTestId('explorer.schema-search')).getByRole('textbox');
    await userEvent.type(input, 'website');
    await waitFor(() => expect(matchOf('org.dxos.type.organization')).toBe('true'));
    await expect(matchOf('org.dxos.type.person')).toBe('false');

    // Reset clears the text and leaves the camera where the search put it.
    const fitted = await settle();
    await expect(fitted).not.toBe(opened);
    await userEvent.click(canvas.getByTestId('explorer.schema-search.reset'));
    await waitFor(() => expect(matchOf('org.dxos.type.person')).toBeNull());
    await expect(input).toHaveValue('');
    await expect(await settle()).toBe(fitted);

    await userEvent.type(input, 'website');
    await waitFor(() => expect(matchOf('org.dxos.type.organization')).toBe('true'));
    await userEvent.click(canvas.getByTestId('explorer.home'));
    await waitFor(() => expect(matchOf('org.dxos.type.person')).toBeNull());
    await expect(input).toHaveValue('');
  },
};
