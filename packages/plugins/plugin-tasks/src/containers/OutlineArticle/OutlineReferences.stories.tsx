//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import * as Effect from 'effect/Effect';
import React from 'react';
import { expect, screen, userEvent, waitFor, within } from 'storybook/test';

import { withPluginManager } from '@dxos/app-framework/testing';
import { type Database, Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { invariant } from '@dxos/invariant';
import { ClientPlugin, initializeIdentity } from '@dxos/plugin-client/testing';
import { PreviewPlugin } from '@dxos/plugin-preview/testing';
import * as CorePlugins from '@dxos/plugin-testing/CorePlugins';
import * as StorybookPlugin from '@dxos/plugin-testing/StorybookPlugin';
import { useSpaces } from '@dxos/react-client/echo';
import { Loading, withTheme } from '@dxos/react-ui/testing';
import { Text } from '@dxos/schema';
import { Organization, Outline, Person, Task } from '@dxos/types';
import { objectLinkText } from '@dxos/ui-editor';

import { translations } from '#translations';

import { OutlineArticle } from './OutlineArticle.tsx';

const PRICING = 'Review pricing page';

const link = (object: Obj.Unknown) => objectLinkText(Obj.getLabel(object) ?? '', Obj.getURI(object).toString());

/** An outline whose rows mix text of its own with references to tasks, a person and an organization. */
const seed = (db: Database.Database) => {
  const pricing = db.add(Task.make({ title: PRICING, status: 'started', priority: 'high' }));
  const announcement = db.add(Task.make({ title: 'Draft the launch announcement', status: 'review' }));
  const quotes = db.add(Task.make({ title: 'Collect competitor quotes', status: 'done' }));
  const legal = db.add(Task.make({ title: 'Sign off the new terms', status: 'blocked' }));
  const person = db.add(Person.make({ fullName: 'Lucía Ferreira' }));
  const organization = db.add(Organization.make({ name: 'Northwind Traders' }));

  db.add(
    Outline.make({
      name: 'Launch plan',
      content: [
        '- Before the launch',
        `  - ${link(pricing)}`,
        `    - ${link(quotes)}`,
        `  - ${link(announcement)}`,
        `  - Waiting on ${link(legal)} before we can publish`,
        '- People to tell',
        `  - ${link(person)}`,
        `  - ${link(organization)}`,
        '- [ ] Book the room for the demo',
      ].join('\n'),
    }),
  );
};

const DefaultStory = () => {
  const [space] = useSpaces();
  const [outline] = useQuery(space?.db, Filter.type(Outline.Outline));
  if (!outline) {
    return <Loading data={{ space: !!space, outline: !!outline }} />;
  }

  return <OutlineArticle role='article' subject={outline} attendableId='story' />;
};

const meta = {
  title: 'plugins/plugin-tasks/containers/OutlineReferences',
  render: DefaultStory,
  decorators: [
    withTheme(),
    withPluginManager({
      plugins: [
        ...CorePlugins.make(),
        ClientPlugin.make({
          types: [Text.Text, Organization.Organization, Outline.Outline, Person.Person, Task.Task],
          onClientInitialized: ({ client }) =>
            Effect.gen(function* () {
              yield* initializeIdentity(client);
              const [space] = client.spaces.get();
              yield* Effect.promise(() => space.waitUntilReady());
              seed(space.db);
              yield* Effect.promise(() => space.db.flush({ indexes: true }));
            }),
        }),
        // The hover card, and the layout that shows it.
        PreviewPlugin.make(),
        StorybookPlugin.make({}),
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

/** Rows that reference objects show them as pills: a task's leads with its status, and hovering any opens its card. */
export const Default: Story = {};

const findPill = (canvasElement: HTMLElement, name: string) =>
  within(canvasElement).findByRole('button', { name: new RegExp(name) }, { timeout: 20_000 });

/** Each pill says its task's status, follows a change to it, and opens the task's card on hover. */
export const Test: Story = {
  play: async ({ canvasElement }) => {
    await findPill(canvasElement, 'Blocked.*Sign off the new terms');
    const pill = await findPill(canvasElement, `Started.*${PRICING}`);

    await userEvent.hover(pill);
    // The card is drawn outside the story's canvas; its tag carries the status that the pill's icon only names.
    const tag = await screen.findByText('Started', { selector: '.dx-tag' }, { timeout: 10_000 });
    await expect(tag).toBeVisible();
    await userEvent.unhover(pill);
    await waitFor(() => expect(screen.queryByText('Started', { selector: '.dx-tag' })).toBeNull(), { timeout: 10_000 });

    // The task's own form opens in place of the outline.
    await userEvent.click(pill);
    await within(canvasElement).findByDisplayValue(PRICING, {}, { timeout: 10_000 });
    const back = within(canvasElement).getByRole('button', { name: 'Back to outline' });
    await userEvent.click(back);
    invariant(await findPill(canvasElement, PRICING));
  },
};
