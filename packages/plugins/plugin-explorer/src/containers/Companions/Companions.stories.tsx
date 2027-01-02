//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj } from '@dxos/echo';
import { useQuery, useSpaces } from '@dxos/react-client/echo';
import * as Panel from '@dxos/react-ui/Panel';
import { Loading } from '@dxos/react-ui/testing';
import { Person } from '@dxos/types';

import { translations } from '#translations';

import { makeBrowserCompanions, makeExplorerCompanion } from '../../capabilities/app-graph-builder.ts';
import { DATABASE_COMPANION, EXPLORER_COMPANION, OPERATIONS_COMPANION, SCHEMA_COMPANION } from '../../constants.ts';
import { CompanionPlank, PlankProviders, withExplorerSpace } from '../../testing/index.ts';

/** Stands in for the article of an object, which another plugin draws. */
const ObjectArticle = ({ role, subject }: { role: string; subject: Obj.Unknown }) => (
  <Panel.Root role={role}>
    <Panel.Body classNames='overflow-auto'>
      <pre className='p-4 text-sm' data-testid='story.object'>
        {JSON.stringify(Obj.toJSON(subject), null, 2)}
      </pre>
    </Panel.Body>
  </Panel.Root>
);

/** An object in a plank with the companions the plugin gives any object. */
const DefaultStory = () => {
  const [space] = useSpaces();
  const [subject] = useQuery(space?.db, Filter.type(Person.Person));
  const companions = useMemo(() => [...makeBrowserCompanions(), makeExplorerCompanion()], []);
  if (!space || !subject) {
    return <Loading data={{ space: !!space, subject: !!subject }} />;
  }

  return (
    <PlankProviders>
      <CompanionPlank attendableId={subject.id} companions={companions} initial={SCHEMA_COMPANION} subject={subject}>
        <ObjectArticle role={AppSurface.Article.role} subject={subject} />
      </CompanionPlank>
    </PlankProviders>
  );
};

const meta: Meta = {
  title: 'plugins/plugin-explorer/containers/Companions',
  render: DefaultStory,
  decorators: withExplorerSpace(),
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

/** How long the story's identity, space and objects may take to be there. */
const LOAD = { timeout: 20_000 };

export const Default: Story = {};

/** Beside an object each companion opens on the object's type. */
export const BesideObject: Story = {
  // Only a test, so it is kept out of the sidebar.
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pane = within(await canvas.findByTestId('deck.companion', undefined, LOAD));
    await waitFor(() => expect(pane.getByTestId('explorer.schema-companion.type')).toHaveTextContent('Person'), LOAD);
    await waitFor(() => expect(pane.getAllByTestId('schema-browser.entity').length).toBeGreaterThan(1), LOAD);

    await userEvent.click(pane.getByTestId(`deck.companion.tab.${DATABASE_COMPANION}`));
    await waitFor(() => expect(pane.getByTestId('object-browser.type')).toHaveTextContent('Person'), LOAD);

    await userEvent.click(pane.getByTestId(`deck.companion.tab.${OPERATIONS_COMPANION}`));
    // Person is given by Find people and taken by Assign task.
    await waitFor(() => expect(pane.getAllByTestId('operation-list.item')).toHaveLength(2), LOAD);
  },
};

/** The graph companion shows the explorer, on the objects linked to the plank's object. */
export const Graph: Story = {
  // Only a test, so it is kept out of the sidebar.
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pane = within(await canvas.findByTestId('deck.companion', undefined, LOAD));
    await userEvent.click(await pane.findByTestId(`deck.companion.tab.${EXPLORER_COMPANION}`, undefined, LOAD));
    await waitFor(() => expect(pane.getByTestId('explorer.view')).toBeInTheDocument(), LOAD);
    // The graph opens on the object's own part of the space.
    await waitFor(() => expect(pane.getByTestId('explorer.local')).toHaveAttribute('aria-pressed', 'true'), LOAD);
  },
};
