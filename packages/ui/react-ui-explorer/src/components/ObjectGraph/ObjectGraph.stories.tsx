//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { createMemorySource } from '../../model/index.ts';
import { createSampleGraph } from '../../testing/index.ts';
import { ObjectGraph, type ObjectGraphProps } from './ObjectGraph.tsx';

type StoryProps = Pick<ObjectGraphProps, 'focus' | 'limit'>;

/** The graph round an object that a click on another card puts in the middle, as a host does. */
const DefaultStory = ({ focus: initial, limit }: StoryProps) => {
  const source = useMemo(() => createMemorySource(createSampleGraph()), []);
  const [focus, setFocus] = useState(initial);
  return <ObjectGraph source={source} focus={focus} limit={limit} onFocusChange={setFocus} />;
};

const meta: Meta<StoryProps> = {
  title: 'ui/react-ui-explorer/ObjectGraph',
  render: DefaultStory,
  decorators: [withRegistry, withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
};

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD = { timeout: 10_000 };

const centerOf = (card: HTMLElement) => {
  const { left, width } = card.getBoundingClientRect();
  return left + width / 2;
};

/** The first person of the sample graph, whom many tasks point at, between those and what the person points at. */
export const Default: Story = {
  args: { focus: 'Person-0' },
};

/** The checks of the default story, kept out of the sidebar. */
export const Spec: Story = {
  ...Default,
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cards = await waitFor(async () => {
      const cards = canvas.getAllByTestId('object-navigator.node');
      await expect(cards.length).toBeGreaterThan(2);
      return cards;
    }, LOAD);
    const middle = cards.filter((card) => card.dataset.selected !== undefined);
    await expect(middle.map((card) => card.dataset.nodeId)).toEqual(['Person-0']);
    // The person's cards stand either side of it, each joined to it by a line.
    const others = cards.filter((card) => card.dataset.selected === undefined);
    await expect(others.some((card) => centerOf(card) < centerOf(middle[0]))).toBe(true);
    await expect(others.some((card) => centerOf(card) > centerOf(middle[0]))).toBe(true);
    await waitFor(
      () => expect(canvasElement.querySelectorAll('path[data-link-id]').length).toBeGreaterThanOrEqual(others.length),
      LOAD,
    );

    // Another card that is clicked is the object the graph is then drawn round.
    const next = others[0].dataset.nodeId;
    await userEvent.click(others[0]);
    await waitFor(
      () =>
        expect(
          canvasElement.querySelector<HTMLElement>('[data-testid="object-navigator.node"][data-selected]'),
        ).toHaveAttribute('data-node-id', next),
      LOAD,
    );
  },
};

/** A side that has more objects than it may show counts the rest on a card of its own. */
export const Limited: Story = {
  args: { focus: 'Person-0', limit: 3 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('object-graph.more', undefined, LOAD)).toHaveTextContent(/more/);
  },
};
