//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo, useState } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import '@dxos/react-ui/theme.css';
import { SpaceId } from '@dxos/keys';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { useCredential, useListedServices, useRegistryRows, useServiceSearch } from '../../hooks/useServices.ts';
import { credentialSourceOf, visibleGroups } from '../../services.ts';
import {
  type MockBrokerOptions,
  type MockRegistryOptions,
  mockBroker,
  mockRegistries,
} from '../../testing/services.ts';
import { ServicesPanel } from './ServicesPanel.tsx';

const SPACE = SpaceId.random();

const COMPOSER = {
  name: 'Composer Plugin Registry',
  site: 'Enabled plugins',
  icon: 'ph--squares-four--regular',
  hue: 'emerald',
};

type StoryArgs = MockRegistryOptions &
  MockBrokerOptions & {
    /** The text in the search box as the story opens. */
    query?: string;
    /** The listing selected as the story opens. */
    selected?: string;
  };

/** The panel over mocked registries, searched through the same hooks and broker composition the container uses. */
const DefaultStory = ({ query: initialQuery = '', selected: initialSelected, failing, latency, tokens }: StoryArgs) => {
  const sources = useMemo(() => mockRegistries({ failing, latency }), [failing, latency]);
  const broker = useMemo(() => mockBroker(sources, { tokens }), [sources, tokens]);
  const registries = useRegistryRows({ sources, broker, composer: COMPOSER });

  const [query, setQuery] = useState(initialQuery);
  const [selected, setSelected] = useState(initialSelected);
  const { searching, result } = useServiceSearch({ broker, space: SPACE, text: query });
  const listed = useListedServices(broker);
  const groups = useMemo(
    () => visibleGroups({ query, result, listed }, registries),
    [query, result, listed, registries],
  );
  const service = groups?.flatMap((group) => group.services).find((candidate) => candidate.key === selected);
  const credential = useCredential({
    broker,
    space: SPACE,
    source: service && credentialSourceOf(service, registries),
  });

  return (
    <ServicesPanel
      registries={registries}
      query={query}
      onQueryChange={setQuery}
      searching={searching}
      groups={groups}
      selected={selected}
      onSelect={setSelected}
      credential={credential}
    />
  );
};

const meta = {
  title: 'plugins/plugin-registry/components/ServicesPanel',
  render: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', classNames: 'bg-base-surface' })],
  parameters: { layout: 'fullscreen', translations },
} satisfies Meta<StoryArgs>;

export default meta;

type Story = StoryObj<typeof meta>;

/** Before a search: the registries the space's agents reach in one line, each sized as it states, and the app's own services. */
export const Empty: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(
        within(canvas.getByTestId('services.registry.apify.com')).getByTestId('services.registry.count'),
      ).toHaveTextContent('18,342'),
    );
    // The MCP registry states no size, so its chip shows none.
    await expect(
      within(canvas.getByTestId('services.registry.registry.modelcontextprotocol.io')).queryByTestId(
        'services.registry.count',
      ),
    ).toBeNull();
    // The app's own providers are counted from the broker's live listing, which arrives after the first render.
    await waitFor(() =>
      expect(
        within(canvas.getByTestId('services.registry.composer')).getByTestId('services.registry.count'),
      ).toHaveTextContent('4'),
    );
    // With no query the page lists the app's own providers rather than an empty grid.
    await canvas.findByTestId('services.result.org.dxos.service.geocoder');
  },
};

/** A search that every source answers: one card per listing, tagged with its registry, the app's own providers last. */
export const Results: Story = {
  args: { query: 'weather' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const guru = await canvas.findByTestId('services.result.apis.guru/weather.gov');
    await expect(guru).toHaveTextContent('APIs.guru');
    await expect(within(guru).getByTestId('services.result.methods')).toHaveTextContent('getAlertsActive, getPoint');
    await canvas.findByTestId('services.result.org.dxos.service.weather');
    await expect(canvas.getByTestId('services.result.apify.com/apify/weather-scraper')).toHaveTextContent('Free');
  },
};

/** A registry's chip narrows the results to the listings it holds; a second click shows them all again. */
export const Narrowed: Story = {
  args: { query: 'weather' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('services.result.apis.guru/weather.gov');
    const chip = canvas.getByTestId('services.registry.apify.com');
    await userEvent.click(chip);
    await expect(chip).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(canvas.queryByTestId('services.result.apis.guru/weather.gov')).toBeNull());
    await expect(canvas.getByTestId('services.result.apify.com/apify/weather-scraper')).toBeInTheDocument();
    await userEvent.click(chip);
    await canvas.findByTestId('services.result.apis.guru/weather.gov');
  },
};

/** A registry whose catalog does not load is reported, and the others still answer. */
export const FailingRegistry: Story = {
  args: { query: 'weather', failing: ['apis.guru'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('services.error.apis.guru')).toHaveTextContent(
      'The APIs.guru catalog did not answer.',
    );
    await canvas.findByTestId('services.result.apify.com/apify/weather-scraper');
  },
};

/** A selected listing beside the results: its methods, price and whether the space holds the token it needs. */
export const Selected: Story = {
  args: { query: 'google maps', selected: 'apify.com/compass/crawler-google-places', tokens: ['apify.com'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const detail = await canvas.findByTestId('services.detail');
    await expect(within(detail).getByTestId('services.method.run')).toHaveTextContent('run()');
    await waitFor(() =>
      expect(within(detail).getByTestId('services.detail.credential')).toHaveAttribute('data-state', 'present'),
    );
  },
};

/** Selecting a listing whose token the space lacks says to add one; selecting one with parameters lists them. */
export const Test: Story = {
  args: { query: 'weather' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByTestId('services.result.apify.com/apify/weather-scraper'));
    const detail = await canvas.findByTestId('services.detail');
    await waitFor(() =>
      expect(within(detail).getByTestId('services.detail.credential')).toHaveAttribute('data-state', 'missing'),
    );

    await userEvent.click(canvas.getByTestId('services.result.apis.guru/weather.gov'));
    await waitFor(() =>
      expect(
        within(canvas.getByTestId('services.detail')).getByTestId('services.method.getGridpointForecast'),
      ).toHaveTextContent('getGridpointForecast(wfo, x, y, units?)'),
    );
  },
};
