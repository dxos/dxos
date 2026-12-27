//
// Copyright 2026 DXOS.org
//

/** A listing the Services page recommends, by the key its registry lists it under. */
export type RecommendedService = {
  /** The listing key: the registry's id and its local name (`apify.com/compass/crawler-google-places`), or a provider's contract key. */
  readonly key: string;
  /** Why it is on the list. */
  readonly why: string;
};

/**
 * The services the Services page opens on, before any search: well-known listings of the registries the app reaches and
 * of the app's own providers. Each is looked up by key through the broker's search, which reads listing metadata only,
 * so showing one calls nothing; a key no reachable source lists is left out.
 */
export const RECOMMENDED_SERVICES: readonly RecommendedService[] = [
  {
    key: 'apify.com/compass/crawler-google-places',
    why: 'Places, reviews and opening hours for trip and local plans.',
  },
  { key: 'apify.com/apify/website-content-crawler', why: 'Turns any site into clean text an agent can read.' },
  { key: 'apify.com/voyager/booking-scraper', why: 'Hotel prices and availability for a destination and dates.' },
  { key: 'apify.com/streamers/youtube-scraper', why: 'Videos, channels and their stats for research.' },
  { key: 'apis.guru/wikimedia.org', why: 'Wikipedia articles and media, free and keyless.' },
  { key: 'apis.guru/nasa.gov:apod', why: "NASA's astronomy picture of the day, a classic first API." },
  { key: 'apis.guru/exchangerate-api.com', why: 'Currency conversion rates for budgets and invoices.' },
  { key: 'apis.guru/nytimes.com:article_search', why: 'Search the New York Times archive.' },
  { key: 'apis.guru/github.com', why: 'Repositories, issues and pull requests.' },
  { key: 'apis.guru/xkcd.com', why: 'A tiny keyless API to try a first call against.' },
  {
    key: 'registry.modelcontextprotocol.io/com.microsoft/microsoft-learn-mcp',
    why: 'Microsoft documentation as MCP tools, with no key.',
  },
  { key: 'registry.modelcontextprotocol.io/ai.exa/exa', why: 'Web search built for agents.' },
  { key: 'org.dxos.service.studio.videoGenerator', why: 'Short clips from the video models the app has enabled.' },
  { key: 'org.dxos.service.finance.priceSource', why: 'Stock and currency prices from the finance plugin.' },
];

/** The keys of {@link RECOMMENDED_SERVICES}, in order. */
export const RECOMMENDED_KEYS: readonly string[] = RECOMMENDED_SERVICES.map((service) => service.key);
