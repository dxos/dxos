//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, waitFor, within } from 'storybook/test';

import * as Panel from '@dxos/react-ui/Panel';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as ToggleGroup from '@dxos/react-ui/ToggleGroup';
import * as Toolbar from '@dxos/react-ui/Toolbar';

import { translations } from '#translations';

import { type HypercubeViewMode, createMemorySource } from '../../model/index.ts';
import { COMPANION_FRAME_TEST_ID, CompanionFrame, createSampleGraph } from '../../testing/index.ts';
import * as Hypercube from './Hypercube.tsx';
import { type HypercubeCardMode, type HypercubeFieldMode } from './NodeCard.tsx';

type StoryProps = {
  mode: HypercubeViewMode;
  cardMode: HypercubeCardMode;
  fieldMode?: HypercubeFieldMode;
  flow?: Hypercube.Flow;
  /** Ids focused on mount; the first person is the sample graph's hub. */
  focus: string[];
};

const DefaultStory = ({
  mode: initialMode,
  cardMode: initialCardMode,
  fieldMode: initialFieldMode = 'all',
  flow,
  focus,
}: StoryProps) => {
  const source = useMemo(() => createMemorySource(createSampleGraph()), []);
  const [mode, setMode] = useState<HypercubeViewMode>(initialMode);
  const [cardMode, setCardMode] = useState<HypercubeCardMode>(initialCardMode);
  const [fieldMode, setFieldMode] = useState<HypercubeFieldMode>(initialFieldMode);

  return (
    <Hypercube.Root
      source={source}
      defaultFocus={focus}
      mode={mode}
      flow={flow}
      cardMode={cardMode}
      fieldMode={fieldMode}
    >
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Toolbar.ToggleGroup
              type='single'
              value={mode}
              onValueChange={(value) => value && setMode(value === 'expand' ? 'expand' : 'center')}
              aria-label='Navigation'
            >
              <ToggleGroup.Item value='center' icon='ph--crosshair--regular' label='Re-center on click' iconOnly />
              <ToggleGroup.Item
                value='expand'
                icon='ph--arrows-out-line-horizontal--regular'
                label='Expand on click'
                iconOnly
              />
            </Toolbar.ToggleGroup>
            <Toolbar.ToggleGroup
              type='single'
              value={cardMode}
              onValueChange={(value) => value && setCardMode(value === 'full' ? 'full' : 'compact')}
              aria-label='Card size'
            >
              <ToggleGroup.Item value='compact' icon='ph--rows--regular' label='Compact cards' iconOnly />
              <ToggleGroup.Item value='full' icon='ph--cards--regular' label='Full cards' iconOnly />
            </Toolbar.ToggleGroup>
            <Toolbar.ToggleGroup
              type='single'
              value={fieldMode}
              onValueChange={(value) => value && setFieldMode(value === 'references' ? 'references' : 'all')}
              aria-label='Fields'
              disabled={cardMode !== 'full'}
            >
              <ToggleGroup.Item value='all' icon='ph--list-bullets--regular' label='All fields' iconOnly />
              <ToggleGroup.Item value='references' icon='ph--link--regular' label='References only' iconOnly />
            </Toolbar.ToggleGroup>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body asChild>
          <Hypercube.Viewport />
        </Panel.Body>
      </Panel.Root>
    </Hypercube.Root>
  );
};

const meta = {
  title: 'ui/react-ui-explorer/Hypercube',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' })],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The article: clicking any card re-centers on it; shift-click adds it to the focus. */
export const Article: Story = {
  args: { mode: 'center', cardMode: 'full', focus: ['Person-0'] },
};

/** Clicking a descendant appends its descendants (and an ancestor prepends its ancestors), scrolling horizontally. */
export const Expand: Story = {
  args: { mode: 'expand', cardMode: 'compact', focus: ['Project-0'] },
};

/** Several focused objects share one pair of side columns; a shared neighbor is one card with several links. */
export const MultipleFocus: Story = {
  args: { mode: 'center', cardMode: 'compact', focus: ['Person-0', 'Person-1', 'Project-2'] },
};

/** The first task's assignee also reviews it: both fields keep their ports and their links join into one. */
export const MergedLink: Story = {
  args: { mode: 'center', cardMode: 'full', focus: ['Task-0'] },
};

/** Full cards showing only their reference fields, the fields that carry ports. */
export const ReferencesOnly: Story = {
  args: { mode: 'center', cardMode: 'full', fieldMode: 'references', focus: ['Project-0'] },
};

/** The columns run top to bottom, each a row, with links from the bottom of one card to the top of the next. */
export const Down: Story = {
  args: { mode: 'center', cardMode: 'compact', flow: 'down', focus: ['Project-0'] },
  play: async ({ canvasElement }) => {
    const rows = () =>
      [...canvasElement.querySelectorAll('[data-column-key]')].map((row) => row.getBoundingClientRect());
    await waitFor(() => expect(rows().length).toBeGreaterThan(1));
    const [first, second] = rows();
    await expect(second.top).toBeGreaterThanOrEqual(first.bottom);
    // Every link leaves its source card downward and enters its target from above.
    await waitFor(() => expect(canvasElement.querySelectorAll('circle[data-link]').length).toBeGreaterThan(0));
    const y = (key: string) =>
      Number(canvasElement.querySelector(`circle[data-key="${CSS.escape(key)}"]`)?.getAttribute('cy'));
    const links = new Set(
      [...canvasElement.querySelectorAll('circle[data-link]')].map((dot) => dot.getAttribute('data-link')!),
    );
    for (const link of links) {
      await expect(y(`${link}|start|0`)).toBeLessThan(y(`${link}|end`));
    }
  },
};

/** The companion: a pane one card wide, where the columns run down so that nothing is cut off at its side. */
export const Companion: Story = {
  args: { mode: 'center', cardMode: 'compact', flow: 'down', focus: ['Project-0'] },
  decorators: [
    (Story) => (
      <CompanionFrame>
        <Story />
      </CompanionFrame>
    ),
  ],
  play: async ({ canvasElement }) => {
    const frame = within(canvasElement).getByTestId(COMPANION_FRAME_TEST_ID).getBoundingClientRect();
    const rows = () =>
      [...canvasElement.querySelectorAll('[data-column-key]')].map((row) => row.getBoundingClientRect());
    await waitFor(() => expect(rows().length).toBeGreaterThan(1));
    const [first, second] = rows();
    await expect(second.top).toBeGreaterThanOrEqual(first.bottom);
    // The focused card is whole within the pane.
    const card = within(canvasElement)
      .getAllByTestId('hypercube.node')
      .filter((node) => node.dataset.nodeId === 'Project-0')[0]
      .getBoundingClientRect();
    await expect(card.left).toBeGreaterThanOrEqual(frame.left);
    await expect(card.right).toBeLessThanOrEqual(frame.right);
  },
};
