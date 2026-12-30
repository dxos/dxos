//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withRegistry, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { COMPOSER_SERVICES } from './composer-services.ts';
import { SERVICE_ARRANGEMENTS, ServiceGraph } from './ServiceGraph.tsx';
import { ServiceGraphView } from './ServiceGraphView.tsx';
import { ServiceNavigator } from './ServiceNavigator.tsx';
import { LARGE_SERVICES, SERVICES } from './testing.ts';

const meta = {
  title: 'plugins/plugin-devtools/components/ServiceGraph',
  component: ServiceGraphView,
  decorators: [withRegistry, withTheme()],
  parameters: { layout: 'fullscreen', translations },
  args: { hostId: 'local', services: SERVICES },
} satisfies Meta<typeof ServiceGraphView>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Narrow, as in the deck companion: the selected provider's card sits under the graph. */
export const Default: Story = {
  decorators: [withLayout({ layout: 'column', classNames: 'w-(--dx-r1-size)' })],
};

/** As the devtools article draws it: one card per provider, framed by host, the selected one's full card beside it. */
export const Article: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { orientation: 'horizontal' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('service-graph')).toBeInTheDocument();
    const cards = await canvas.findAllByTestId('service-graph.node');
    await expect(cards).toHaveLength(SERVICES.length);
    // The arrows are the requirements, so a card on the canvas lists none.
    await expect(canvas.queryAllByTestId('service-requirement')).toHaveLength(0);
  },
};

/** The larger stack in each arrangement side by side: the illustrator's semantic grid and the canvas's topological ones. */
export const Arrangements: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: LARGE_SERVICES },
  render: ({ hostId, services }) => (
    // A hairline gap over the separator colour draws the grid lines between panes.
    <Layout.Grid cols={3} rows={2} classNames='dx-fill gap-px bg-separator'>
      {SERVICE_ARRANGEMENTS.map((arrangement) => (
        <div key={arrangement} className='relative bg-base-surface' data-testid={`arrangement.${arrangement}`}>
          <ServiceGraph hostId={hostId} services={services} arrangement={arrangement} />
          <div className='absolute top-2 left-2 rounded-sm bg-modal-surface px-2 py-1 text-sm'>{arrangement}</div>
        </div>
      ))}
    </Layout.Grid>
  ),
};

/** One provider at a time: its dependents to the left, its requirements to the right; click a card to re-center. */
export const ObjectNavigator: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  render: ({ hostId, services }) => (
    <ServiceNavigator hostId={hostId} services={services} defaultFocus={['system/process-manager']} />
  ),
};

/** The larger stack, focused on a provider in the middle of it, so both dependents and requirements fan out. */
export const ObjectNavigatorLarge: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: LARGE_SERVICES },
  render: ({ hostId, services }) => (
    <ServiceNavigator hostId={hostId} services={services} defaultFocus={['system/ProcessManager']} />
  ),
};

/** What a local Composer dev build reaches: the whole graph, layered, since the semantic grid takes seconds at this size. */
export const ComposerGraph: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: COMPOSER_SERVICES, orientation: 'horizontal', arrangement: 'crossings' },
};

/** The same services in the ObjectNavigator, opened on the most linked provider. */
export const ComposerNavigator: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: COMPOSER_SERVICES },
  render: ({ hostId, services }) => <ServiceNavigator hostId={hostId} services={services} />,
};

/** Every Composer service in the middle column: what each depends on to the right, what depends on it to the left. */
export const ComposerNavigatorAll: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: COMPOSER_SERVICES },
  render: ({ hostId, services }) => (
    <ServiceNavigator
      hostId={hostId}
      services={services}
      defaultFocus={services.map((service) => service.id)}
      cardMode='compact'
    />
  ),
};

/** The Composer services nothing else requires, the top of the stack, with what they need beside them. */
export const ComposerNavigatorRoots: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: COMPOSER_SERVICES },
  render: ({ hostId, services }) => {
    const required = new Set(services.flatMap((service) => service.requires.map((requirement) => requirement.key)));
    const roots = services.filter((service) => !required.has(service.key)).map((service) => service.id);
    return <ServiceNavigator hostId={hostId} services={services} defaultFocus={roots} cardMode='compact' />;
  },
};

/** The whole Composer graph on one page: the roots of the stack, then every column of what they require. */
export const ComposerNavigatorExpanded: Story = {
  decorators: [withLayout({ layout: 'fullscreen' })],
  args: { services: COMPOSER_SERVICES },
  render: ({ hostId, services }) => <ServiceNavigator hostId={hostId} services={services} expanded />,
};
