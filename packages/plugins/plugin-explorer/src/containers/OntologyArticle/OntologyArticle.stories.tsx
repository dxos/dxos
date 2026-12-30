//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { invariant } from '@dxos/invariant';
import { type Space, useSpaces } from '@dxos/react-client/echo';
import { Loading } from '@dxos/react-ui/testing';

import { useExplorerViewState } from '#hooks';
import { translations } from '#translations';

import { getOntologyOmitted, makeBrowserCompanions } from '../../capabilities/app-graph-builder.ts';
import { DATABASE_COMPANION, OPERATIONS_COMPANION, SCHEMA_COMPANION } from '../../constants.ts';
import { CompanionPlank, PlankProviders, withExplorerSpace } from '../../testing/index.ts';
import { OntologyArticle } from './OntologyArticle.tsx';

/** The ontology of a space with the companions the plugin gives its node. */
const Plank = ({ space }: { space: Space }) => {
  const [{ layer }] = useExplorerViewState(space.id);
  const companions = useMemo(
    () => makeBrowserCompanions(space, { omit: getOntologyOmitted({ layer }) }),
    [space, layer],
  );
  return (
    <CompanionPlank attendableId={space.id} companions={companions} initial={OPERATIONS_COMPANION}>
      <OntologyArticle role={AppSurface.Article.role} attendableId={space.id} db={space.db} />
    </CompanionPlank>
  );
};

const DefaultStory = () => {
  const [space] = useSpaces();
  if (!space) {
    return <Loading data={{ space: !!space }} />;
  }

  return (
    <PlankProviders>
      <Plank space={space} />
    </PlankProviders>
  );
};

const meta: Meta = {
  title: 'plugins/plugin-explorer/containers/OntologyArticle',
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

/** Keeps a story that is only a test out of the sidebar, where the article has one story. */
const TEST_ONLY = ['!dev'];

export const Default: Story = {};

/**
 * A type chosen in the ontology is the one both companions are on: Operations lists what takes or gives it, and
 * Database lists its objects.
 */
/** A card chosen in the browser beside an ontology that is on no type stays chosen. */
export const Browsing: Story = {
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pane = within(await canvas.findByTestId('deck.companion', undefined, LOAD));
    await userEvent.click(await pane.findByTestId(`deck.companion.tab.${DATABASE_COMPANION}`, undefined, LOAD));
    await waitFor(() => expect(pane.getByTestId('object-browser.type')).toHaveTextContent('Person'), LOAD);
    const [card] = await pane.findAllByTestId('object-card', undefined, LOAD);
    await userEvent.click(card);
    await waitFor(() => expect(pane.getAllByTestId('object-browser.column')).toHaveLength(2), LOAD);
    await new Promise((resolve) => setTimeout(resolve, 500));
    await expect(pane.getAllByTestId('object-browser.column')).toHaveLength(2);
  },
};

export const Companions: Story = {
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pane = within(await canvas.findByTestId('deck.companion', undefined, LOAD));
    await pane.findByTestId('explorer.operations-companion.empty', undefined, LOAD);
    // Beside the ontology there is no second schema, and the companion that is shown is the one whose tab is marked.
    await expect(pane.queryByTestId(`deck.companion.tab.${SCHEMA_COMPANION}`)).toBeNull();
    await expect(pane.getByTestId(`deck.companion.tab.${OPERATIONS_COMPANION}`)).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const person = await waitFor(() => {
      const box = canvasElement.querySelector<HTMLElement>('[data-typename="org.dxos.type.person"]');
      invariant(box, 'no box for the person type');
      return box;
    }, LOAD);
    await userEvent.click(person);
    const items = await pane.findAllByTestId('operation-list.item', undefined, LOAD);
    // Person is given by Find people and taken by Assign task; Ping names no type.
    await expect(items).toHaveLength(2);

    await userEvent.click(pane.getByTestId(`deck.companion.tab.${DATABASE_COMPANION}`));
    await waitFor(() => expect(pane.getByTestId('object-browser.type')).toHaveTextContent('Person'), LOAD);
    await expect(pane.getAllByTestId('object-browser.column')).toHaveLength(1);
    // The plank and its companion are one attended thing, so the tab that was clicked is the primary one.
    await waitFor(
      () =>
        expect(pane.getByTestId(`deck.companion.tab.${DATABASE_COMPANION}`)).toHaveAttribute('data-variant', 'primary'),
      LOAD,
    );
  },
};

/** An arrow key moves the selection to the box that lies that way, and stays where none does. */
export const Keyboard: Story = {
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const boxOf = (typename: string) => {
      const box = canvasElement.querySelector<HTMLElement>(`[data-typename="${typename}"]`);
      invariant(box, `no box for ${typename}`);
      return box;
    };
    await waitFor(() => boxOf('org.dxos.type.organization'), LOAD);
    // Each type that arrives is another drawing, which is made again and takes the focus with it.
    await waitFor(() => boxOf('org.dxos.type.task'), LOAD);
    const person = await waitFor(() => boxOf('org.dxos.type.person'), LOAD);
    // The name, as a click in the middle of the box may land on a field's type, which is a control of its own.
    await userEvent.click(within(person).getByTestId('schema-browser.typename'));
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
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const fields = () => canvasElement.querySelectorAll('[data-testid="schema-fields.field"]').length;
    await waitFor(() => expect(fields()).toBeGreaterThan(0), LOAD);
    const toggle = canvas.getByTestId('explorer.schema-detailed');
    // How far the middle of the boxes is from the middle of the canvas.
    const offCenter = () => {
      const view = canvas.getByTestId('scene-view').getBoundingClientRect();
      const boxes = [...canvasElement.querySelectorAll<HTMLElement>('[data-typename]')].map((box) =>
        box.getBoundingClientRect(),
      );
      const left = Math.min(...boxes.map((box) => box.left));
      const right = Math.max(...boxes.map((box) => box.right));
      const top = Math.min(...boxes.map((box) => box.top));
      const bottom = Math.max(...boxes.map((box) => box.bottom));
      return Math.hypot(
        (left + right) / 2 - (view.left + view.width / 2),
        (top + bottom) / 2 - (view.top + view.height / 2),
      );
    };
    await waitFor(() => expect(toggle).toHaveAttribute('aria-pressed', 'true'));

    await userEvent.click(toggle);
    await waitFor(() => expect(fields()).toBe(0));
    // The boxes are another size, and the drawing is fitted again, so it is in the middle of the canvas.
    await waitFor(() => expect(offCenter()).toBeLessThan(4), LOAD);
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect(canvas.getAllByTestId('schema-browser.typename').length).toBeGreaterThan(0);

    await userEvent.click(toggle);
    await waitFor(() => expect(fields()).toBeGreaterThan(0));
  },
};

/** The lines are the types' refs and relations, or else the operations that take one type and give another. */
export const Layers: Story = {
  tags: TEST_ONLY,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const relations = await canvas.findByTestId('explorer.layer.semantic', undefined, LOAD);
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-typename]').length).toBe(3), LOAD);
    await expect(relations).toHaveAttribute('aria-checked', 'true');
    await expect(canvas.queryAllByText('Find people')).toHaveLength(0);

    const pane = within(canvas.getByTestId('deck.companion'));
    await expect(pane.getByTestId(`deck.companion.tab.${OPERATIONS_COMPANION}`)).toBeVisible();
    await userEvent.click(canvas.getByTestId('explorer.layer.kinetic'));
    // The operations are in the diagram, so the companion that lists them is not offered beside it.
    await waitFor(() => expect(pane.queryByTestId(`deck.companion.tab.${OPERATIONS_COMPANION}`)).toBeNull(), LOAD);
    // A line's name is drawn more than once.
    await canvas.findAllByText('Find people', undefined, LOAD);
    await canvas.findAllByText('Assign task', undefined, LOAD);

    await userEvent.click(relations);
    await waitFor(() => expect(canvas.queryAllByText('Find people')).toHaveLength(0), LOAD);
    await pane.findByTestId(`deck.companion.tab.${OPERATIONS_COMPANION}`, undefined, LOAD);
  },
};

/** Searching the types dims the boxes that are not found, and Home clears the search. */
export const Search: Story = {
  tags: TEST_ONLY,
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
