//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';
import { expect, userEvent, waitFor, within } from 'storybook/test';

import '@dxos/react-ui/theme.css';
import { SpaceId } from '@dxos/keys';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';

import { useCredentials, useRegistryRows, useServicesPage } from '../../hooks/useServices.ts';
import { type ServicesTab } from '../../services.ts';
import {
  type MockBrokerOptions,
  type MockRegistryOptions,
  mockBroker,
  mockRegistries,
} from '../../testing/services.ts';
import { ServiceRegistries } from './ServiceRegistries.tsx';
import { SERVICE_CARD_WIDTH } from './ServiceResults.tsx';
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
    /** The tab as the story opens. */
    tab?: ServicesTab;
    /** The text in the search box as the story opens. */
    query?: string;
    /** The listing selected as the story opens. */
    selected?: string;
    /** Shows the registries companion beside the page, as the deck lays them out. */
    companion?: boolean;
  };

/** The page over mocked registries, through the same hooks and broker composition the containers use. */
const DefaultStory = ({ tab, query, selected, failing, latency, tokens, companion }: StoryArgs) => {
  const sources = useMemo(() => mockRegistries({ failing, latency }), [failing, latency]);
  const broker = useMemo(() => mockBroker(sources, { tokens }), [sources, tokens]);
  const registries = useRegistryRows({ sources, broker, composer: COMPOSER });
  const page = useServicesPage({ broker, space: SPACE, registries, initial: { tab, query, selected } });
  const credentialSources = useMemo(
    () => registries.flatMap((registry) => (registry.credential !== undefined ? [registry.credential] : [])),
    [registries],
  );
  const credentials = useCredentials({ broker, space: SPACE, sources: credentialSources });

  const panel = <ServicesPanel registries={registries} {...page} />;
  return companion ? (
    <Layout.Grid grow cols={['fill', '24rem']} classNames='divide-x divide-separator'>
      {panel}
      <ServiceRegistries registries={registries} credentials={credentials} />
    </Layout.Grid>
  ) : (
    panel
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

const widthOf = (element: HTMLElement) => Math.round(element.getBoundingClientRect().width);

/** Before a search: the recommended services as a grid of cards, each marked recommended. */
export const Recommended: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId('services.tab.recommended')).toHaveAttribute('data-state', 'on');
    const scraper = await canvas.findByTestId('services.result.apify.com/compass/crawler-google-places');
    await expect(within(scraper).getByTestId('services.result.recommended')).toBeInTheDocument();
    await canvas.findByTestId('services.result.apis.guru/wikimedia.org');
    await canvas.findByTestId('services.result.registry.modelcontextprotocol.io/ai.exa/exa');
    // The app's own video model is found by the contract it provides.
    await canvas.findByTestId('services.result.org.dxos.service.studio.videoGenerator/mock');
    // A recommended key no source lists is left out rather than shown empty.
    await expect(canvas.queryByTestId('services.result.org.dxos.service.finance.priceSource')).toBeNull();
    // The app's own providers that are not recommended wait for the All tab.
    await expect(canvas.queryByTestId('services.result.org.dxos.service.geocoder')).toBeNull();
  },
};

/** The All tab with no query: the recommended services first, then the app's own providers. */
export const All: Story = {
  args: { tab: 'all' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('services.result.org.dxos.service.geocoder');
    await canvas.findByTestId('services.result.apify.com/compass/crawler-google-places');
  },
};

/** Typing moves to the All tab and searches every registry; the recommended matches come first, marked. */
export const Search: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId('services.result.apis.guru/wikimedia.org');
    await userEvent.type(canvas.getByPlaceholderText('Search every registry…'), 'scraper');
    await waitFor(() => expect(canvas.getByTestId('services.tab.all')).toHaveAttribute('data-state', 'on'));
    const booking = await canvas.findByTestId('services.result.apify.com/voyager/booking-scraper');
    await expect(within(booking).getByTestId('services.result.recommended')).toBeInTheDocument();
    const weather = await canvas.findByTestId('services.result.apify.com/apify/weather-scraper');
    await expect(within(weather).queryByTestId('services.result.recommended')).toBeNull();
    // Back on the recommended tab the query narrows the recommended set alone.
    await userEvent.click(canvas.getByTestId('services.tab.recommended'));
    await waitFor(() => expect(canvas.queryByTestId('services.result.apify.com/apify/weather-scraper')).toBeNull());
    await expect(canvas.getByTestId('services.result.apify.com/voyager/booking-scraper')).toBeInTheDocument();
  },
};

/** A search that every source answers: one card per listing, tagged with its registry. */
export const Results: Story = {
  args: { tab: 'all', query: 'weather' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const guru = await canvas.findByTestId('services.result.apis.guru/weather.gov');
    await expect(guru).toHaveTextContent('APIs.guru');
    await expect(within(guru).getByTestId('services.result.methods')).toHaveTextContent('getAlertsActive, getPoint');
    await canvas.findByTestId('services.result.org.dxos.service.weather');
    await expect(canvas.getByTestId('services.result.apify.com/apify/weather-scraper')).toHaveTextContent('Free');
  },
};

/** A registry whose catalog does not load is reported, and the others still answer. */
export const FailingRegistry: Story = {
  args: { tab: 'all', query: 'weather', failing: ['apis.guru'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId('services.error.apis.guru')).toHaveTextContent(
      'The APIs.guru catalog did not answer.',
    );
    await canvas.findByTestId('services.result.apify.com/apify/weather-scraper');
  },
};

/** A selected listing opens beside the cards in a fixed-width pane, and no card changes width. */
export const Selected: Story = {
  args: { tokens: ['apify.com'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const scraper = await canvas.findByTestId('services.result.apify.com/compass/crawler-google-places');
    await waitFor(() => expect(widthOf(scraper)).toBeGreaterThan(0));
    const before = widthOf(scraper);
    await userEvent.click(scraper);
    const detail = await canvas.findByTestId('services.detail');
    await expect(within(detail).getByTestId('services.method.run')).toHaveTextContent('run()');
    await waitFor(() =>
      expect(within(detail).getByTestId('services.detail.credential')).toHaveAttribute('data-state', 'present'),
    );
    await waitFor(() =>
      expect(widthOf(canvas.getByTestId('services.result.apify.com/compass/crawler-google-places'))).toBe(before),
    );
    await expect(before).toBeLessThanOrEqual(SERVICE_CARD_WIDTH * 16);
  },
};

/** Selecting a listing whose token the space lacks says to add one; selecting one with parameters lists them. */
export const Test: Story = {
  args: { tab: 'all', query: 'weather' },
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

/** The registries companion: each source, its size or that it states none, and the token it calls with. */
export const Companion: Story = {
  args: { companion: true, tokens: ['apify.com'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const registries = await canvas.findByTestId('services.registries');
    const apify = within(registries).getByTestId('services.registry.apify.com');
    await waitFor(() => expect(within(apify).getByTestId('services.registry.count')).toHaveTextContent('18,342'));
    await waitFor(() =>
      expect(within(apify).getByTestId('services.registry.credential')).toHaveAttribute('data-state', 'present'),
    );
    // The MCP registry states no size, so it shows none.
    await expect(
      within(within(registries).getByTestId('services.registry.registry.modelcontextprotocol.io')).queryByTestId(
        'services.registry.count',
      ),
    ).toBeNull();
    // The app's own providers are counted from the broker's live listing.
    await waitFor(() =>
      expect(
        within(within(registries).getByTestId('services.registry.composer')).getByTestId('services.registry.count'),
      ).toHaveTextContent('5'),
    );
  },
};

/** A registry that does not answer is marked in the companion. */
export const CompanionFailing: Story = {
  args: { companion: true, failing: ['apis.guru'] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const guru = await canvas.findByTestId('services.registry.apis.guru');
    await waitFor(() => expect(within(guru).getByTestId('services.registry.error')).toBeInTheDocument());
  },
};
