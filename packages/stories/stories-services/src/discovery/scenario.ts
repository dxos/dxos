//
// Copyright 2026 DXOS.org
//

import { type DemoEvent, type ServiceListing } from './types.ts';

// Responses below were fetched once (2026-12-08) from the keyless endpoints each script names, then trimmed.

export const BUDGET_USD = 2;

export const PROMPT =
  'Plan a weekend in Victoria, BC for under $2: find the weather, any holidays, the CAD rate, a few places to visit, and make a 3-second teaser clip.';

export const REGISTRIES = {
  apisGuru: { id: 'apis.guru', name: 'APIs.guru', site: 'apis.guru', count: 2_529, exact: true },
  apify: { id: 'apify', name: 'Apify Store', site: 'apify.com/store', count: 133_125, exact: true },
  mcp: { id: 'mcp', name: 'MCP Registry', site: 'registry.modelcontextprotocol.io', count: 2_000, exact: false },
  local: { id: 'local', name: 'Local', site: 'this space', count: 4, exact: true },
} as const;

const geocoder: ServiceListing = {
  key: 'apis.guru/gov.bc.ca:geocoder',
  registry: 'apis.guru',
  title: 'BC Geocoder',
  description: 'Province of British Columbia address and occupant search.',
  methods: [
    'getAddresses',
    'getOccupantsNear',
    'getOccupantsNearest',
    'getSitesNear',
    'getIntersectionsNear',
    'getParcelsPids',
  ],
  auth: 'none',
};

const weather: ServiceListing = {
  key: 'mcp/ai.sidetrip.connect/weather',
  registry: 'mcp',
  title: 'Sidetrip Weather',
  description: 'Live forecasts and air quality for any place on earth (Open-Meteo).',
  methods: ['geocode_place', 'current_weather', 'daily_forecast', 'hourly_forecast', 'air_quality'],
  auth: 'none',
};

const holidays: ServiceListing = {
  key: 'apis.guru/canada-holidays.ca',
  registry: 'apis.guru',
  title: 'Canada Holidays API',
  description: 'Statutory holidays for every province and territory.',
  methods: ['Root', 'Holidays', 'Holiday', 'Provinces', 'Province', 'Spec'],
  auth: 'none',
};

const rates: ServiceListing = {
  key: 'apis.guru/exchangerate-api.com',
  registry: 'apis.guru',
  title: 'ExchangeRate-API',
  description: 'Daily exchange rates for 160 currencies.',
  methods: ['getLatest'],
  auth: 'none',
};

const scraper: ServiceListing = {
  key: 'apify/vortex_data/google-maps',
  registry: 'apify',
  title: 'Google Maps Scraper',
  description: 'Places, ratings and contact details from Google Maps.',
  methods: ['run', 'getDataset', 'abort'],
  pricing: '$0.001 / place + $0.00005 / start',
  auth: 'token',
};

const video: ServiceListing = {
  key: 'local/cloudflare:video',
  registry: 'local',
  title: 'Cloudflare AI video',
  description: 'Text-to-video on Workers AI, provided by this space.',
  methods: ['generate', 'models'],
  pricing: '$0.05 / second',
  auth: 'none',
};

const POSTER = `data:image/svg+xml;utf8,${encodeURIComponent(
  [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180">',
    '  <defs>',
    '    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">',
    '      <stop offset="0" stop-color="#2b3a55"/>',
    '      <stop offset="0.6" stop-color="#c77d5b"/>',
    '      <stop offset="1" stop-color="#1d2433"/>',
    '    </linearGradient>',
    '  </defs>',
    '  <rect width="320" height="180" fill="url(#sky)"/>',
    '  <path d="M0 132 L60 118 L92 124 L130 104 L150 104 L150 92 L160 80 L170 92 L170 104 L196 104 L232 122 L320 116 L320 180 L0 180 Z" fill="#141a26"/>',
    '  <g fill="#f3d38a">',
    '    <circle cx="140" cy="110" r="1.4"/><circle cx="150" cy="108" r="1.4"/><circle cx="160" cy="98" r="1.6"/>',
    '    <circle cx="170" cy="108" r="1.4"/><circle cx="180" cy="110" r="1.4"/><circle cx="190" cy="112" r="1.4"/>',
    '  </g>',
    '  <rect y="140" width="320" height="40" fill="#1a2232" opacity="0.85"/>',
    '  <text x="16" y="164" font-family="sans-serif" font-size="13" fill="#e8e8ee">Victoria · Inner Harbour · 3 s</text>',
    '</svg>',
  ].join('\n'),
)}`;

const SCRIPT_1 = [
  `const geocoders = yield* ServiceBroker.query('apis.guru/gov.bc.ca:geocoder');`,
  'const geocoder = yield* geocoders[0];',
  `const place = yield* geocoder.getAddresses({ addressString: 'Victoria BC', maxResults: 1 });`,
  'const [lon, lat] = place.features[0].geometry.coordinates;',
  `const found = yield* ServiceBroker.search({ text: 'weather', limit: 5 });`,
  'return { lat, lon, weather: found.map((info) => info.key) };',
].join('\n');

const SCRIPT_2 = [
  `const forecasts = yield* ServiceBroker.query('mcp/ai.sidetrip.connect/weather');`,
  'const weather = yield* forecasts[0];',
  'const forecast = yield* weather.daily_forecast({ latitude: 48.4283, longitude: -123.3647, forecast_days: 7 });',
  `const calendars = yield* ServiceBroker.query('apis.guru/canada-holidays.ca');`,
  'const calendar = yield* calendars[0];',
  `const province = yield* calendar.Province({ provinceId: 'BC', year: 2026 });`,
  `const exchanges = yield* ServiceBroker.query('apis.guru/exchangerate-api.com');`,
  'const exchange = yield* exchanges[0];',
  `const latest = yield* exchange.getLatest({ base_currency: 'USD' });`,
  `const weekend = forecast.days.filter((day) => day.date >= '2026-12-12' && day.date <= '2026-12-13');`,
  `const upcoming = province.province.holidays.filter((holiday) => holiday.date >= '2026-12-08');`,
  'return { weekend, upcoming, cad: latest.rates.CAD };',
].join('\n');

const SCRIPT_3 = [
  `const scrapers = yield* ServiceBroker.search({ text: 'google maps scraper', limit: 3 });`,
  `const scraper = scrapers.find((info) => info.key === 'apify/vortex_data/google-maps');`,
  'const estimate = 0.00005 + 20 * scraper.metadata.pricing.perPlaceUsd;',
  'const budget = 2;',
  `if (estimate > budget) return { skipped: 'over budget', estimate };`,
  'const actors = yield* ServiceBroker.query(scraper.key);',
  'const actor = yield* actors[0];',
  `const run = yield* actor.run({ searchStringsArray: ['attractions'], locationQuery: 'Victoria, BC', maxCrawledPlacesPerSearch: 20 });`,
  'return run.items;',
].join('\n');

const SCRIPT_4 = [
  `const geocoders = yield* ServiceBroker.query('apis.guru/gov.bc.ca:geocoder');`,
  'const geocoder = yield* geocoders[0];',
  `const near = yield* geocoder.getOccupantsNear({ point: '-123.3647,48.4283', maxDistance: 3000, tags: 'attraction', maxResults: 8 });`,
  'return near.features.map((feature) => feature.properties.occupantName);',
].join('\n');

const SCRIPT_5 = [
  `const [generator] = yield* ServiceBroker.search({ text: 'text to video', limit: 1 });`,
  'const generators = yield* ServiceBroker.query(generator.key);',
  'const video = yield* generators[0];',
  `const prompt = 'Victoria Inner Harbour at dusk in light drizzle, Parliament lights, slow pan';`,
  'const clip = yield* video.generate({ prompt, seconds: 3, width: 1280, height: 720 });',
  'return { url: clip.url, seconds: clip.seconds };',
].join('\n');

const makeScenario = (): DemoEvent[] => {
  // Milliseconds since the session started; each step is placed after the one before it.
  let clock = 0;
  const after = (ms: number) => (clock += ms);
  const output = (id: string, lines: string[], spacing = 320): DemoEvent[] =>
    lines.map((line) => ({ type: 'script-output', at: after(spacing), id, line }));

  return [
    { type: 'session-started', at: 0, budgetUsd: BUDGET_USD },
    { type: 'registry-sized', at: after(120), registry: { ...REGISTRIES.apisGuru } },
    { type: 'registry-sized', at: after(120), registry: { ...REGISTRIES.apify } },
    { type: 'registry-sized', at: after(120), registry: { ...REGISTRIES.mcp } },
    { type: 'registry-sized', at: after(120), registry: { ...REGISTRIES.local } },
    { type: 'message', at: after(600), id: 'm1', role: 'user', text: PROMPT },
    {
      type: 'message',
      at: after(1_400),
      id: 'm2',
      role: 'assistant',
      text: 'I will locate Victoria first, then search every registry for a weather service I can call without a key.',
    },

    // 1. Geocode and discover weather services.
    { type: 'script-started', at: after(900), id: 's1', title: 'Locate Victoria, find weather', source: SCRIPT_1 },
    { type: 'service-discovered', at: after(300), service: geocoder },
    { type: 'service-call', at: after(420), key: geocoder.key, method: 'getAddresses', scriptId: 's1', costUsd: 0 },
    ...output('s1', ['place: Victoria, BC · locality · score 68', 'coordinates: 48.4283, -123.3647']),
    ...output('s1', [
      'search "weather": 5 listings from 2 registries',
      '  mcp/ai.sidetrip.connect/weather · keyless',
      '  mcp/ai.precip/weather · needs a key',
      '  apis.guru/weatherbit.io · needs a key',
      '  apis.guru/visualcrossing.com:weather · needs a key',
      '  mcp/ca.weatherradar/canada-weather · keyless',
    ]),
    { type: 'service-discovered', at: after(200), service: weather },
    { type: 'script-finished', at: after(400), id: 's1', status: 'done' },
    {
      type: 'message',
      at: after(1_000),
      id: 'm3',
      role: 'assistant',
      text: 'Sidetrip’s weather server in the MCP registry is keyless. I will take its forecast with the BC holidays and the USD→CAD rate in one script.',
    },

    // 2. Forecast, holidays and exchange rate.
    { type: 'script-started', at: after(900), id: 's2', title: 'Forecast, holidays, CAD rate', source: SCRIPT_2 },
    { type: 'service-call', at: after(900), key: weather.key, method: 'daily_forecast', scriptId: 's2', costUsd: 0 },
    ...output('s2', [
      'Sat 12 Dec · Overcast · 6.3° / 1.8° · 47% chance of rain',
      'Sun 13 Dec · Moderate drizzle · 6.2° / 4.1° · 71%',
    ]),
    { type: 'service-discovered', at: after(200), service: holidays },
    { type: 'service-call', at: after(500), key: holidays.key, method: 'Province', scriptId: 's2', costUsd: 0 },
    ...output('s2', ['no BC holidays this weekend · next: Christmas Day, Fri 25 Dec']),
    { type: 'service-discovered', at: after(200), service: rates },
    { type: 'service-call', at: after(400), key: rates.key, method: 'getLatest', scriptId: 's2', costUsd: 0 },
    ...output('s2', ['1 USD = 1.42 CAD (2026-12-08)']),
    { type: 'script-finished', at: after(300), id: 's2', status: 'done' },
    {
      type: 'artifact-produced',
      at: after(200),
      artifact: {
        kind: 'table',
        id: 'forecast',
        title: 'Weekend forecast',
        columns: ['Day', 'Conditions', 'High', 'Low', 'Rain'],
        rows: [
          ['Sat 12', 'Overcast', '6.3°', '1.8°', '47%'],
          ['Sun 13', 'Moderate drizzle', '6.2°', '4.1°', '71%'],
        ],
        serviceKey: weather.key,
      },
    },
    {
      type: 'message',
      at: after(1_000),
      id: 'm4',
      role: 'assistant',
      text: 'Cool and drizzly, and no holiday crowds; $1 buys about C$1.42. For places, the Apify Store has a Google Maps scraper. I will price it before running it.',
    },

    // 3. Price the Apify scraper; the run fails without a token.
    { type: 'script-started', at: after(900), id: 's3', title: 'Price a Google Maps scraper', source: SCRIPT_3 },
    ...output('s3', [
      'search "google maps scraper": 3 listings from Apify Store',
      '  apify/lukaskrivka/google-maps-with-contact-details · $0.005 / place',
      '  apify/vortex_data/google-maps · $0.001 / place',
      '  apify/kaix/google-maps-reviews-scraper · $0.00004 / review',
    ]),
    { type: 'service-discovered', at: after(200), service: scraper },
    ...output('s3', ['estimate: 20 places ≈ $0.02 · $2.00 left · fits the budget']),
    {
      type: 'service-call',
      at: after(700),
      key: scraper.key,
      method: 'run',
      scriptId: 's3',
      costUsd: 0.02005,
      error: 'Add an Apify access token to this space',
    },
    {
      type: 'script-finished',
      at: after(200),
      id: 's3',
      status: 'failed',
      error: 'ServiceCallError: Add an Apify access token to this space',
    },
    {
      type: 'message',
      at: after(1_000),
      id: 'm5',
      role: 'assistant',
      text: 'The scraper fits the budget, but this space holds no Apify token, so nothing ran and nothing was charged. I will fall back to the BC geocoder’s free occupant search.',
    },

    // 4. Free fallback for places.
    { type: 'script-started', at: after(900), id: 's4', title: 'Places nearby (free)', source: SCRIPT_4 },
    { type: 'service-call', at: after(600), key: geocoder.key, method: 'getOccupantsNear', scriptId: 's4', costUsd: 0 },
    ...output('s4', [
      'Victoria Police Museum · 850 Caledonia Ave',
      'Greater Victoria Public Library · 735 Broughton St',
      'Downtown Community Activity Centre · 755 Pandora Ave',
      'Victoria Centre Arena Multiplex · 1925 Blanshard St',
      'Victoria Curling Club · 1952 Quadra St',
    ]),
    { type: 'script-finished', at: after(300), id: 's4', status: 'done' },
    {
      type: 'artifact-produced',
      at: after(200),
      artifact: {
        kind: 'table',
        id: 'places',
        title: 'Places nearby',
        columns: ['Place', 'Address'],
        rows: [
          ['Victoria Police Museum', '850 Caledonia Ave'],
          ['Greater Victoria Public Library', '735 Broughton St'],
          ['Downtown Community Activity Centre', '755 Pandora Ave'],
          ['Victoria Centre Arena Multiplex', '1925 Blanshard St'],
          ['Victoria Curling Club', '1952 Quadra St'],
        ],
        serviceKey: geocoder.key,
      },
    },
    {
      type: 'message',
      at: after(1_000),
      id: 'm6',
      role: 'assistant',
      text: 'Now the teaser. The space’s own Cloudflare video generator charges $0.05 a second, so 3 seconds is $0.15.',
    },

    // 5. The teaser clip from the local video generator.
    { type: 'script-started', at: after(900), id: 's5', title: 'Teaser clip', source: SCRIPT_5 },
    { type: 'service-discovered', at: after(300), service: video },
    ...output('s5', ['local/cloudflare:video · $0.05 / second · 3 s ≈ $0.15']),
    { type: 'service-call', at: after(1_400), key: video.key, method: 'generate', scriptId: 's5', costUsd: 0.15 },
    ...output('s5', ['clip: 3.0 s · 1280×720 · teaser.mp4']),
    { type: 'script-finished', at: after(300), id: 's5', status: 'done' },
    {
      type: 'artifact-produced',
      at: after(200),
      artifact: {
        kind: 'clip',
        id: 'teaser',
        title: 'Victoria teaser',
        seconds: 3,
        width: 1280,
        height: 720,
        poster: POSTER,
        serviceKey: video.key,
      },
    },
    {
      type: 'artifact-produced',
      at: after(400),
      artifact: {
        kind: 'itinerary',
        id: 'itinerary',
        title: 'Weekend in Victoria, BC',
        days: [
          {
            label: 'Saturday 12 Dec',
            weather: 'Overcast, 6° / 2°',
            items: ['Victoria Police Museum', 'Greater Victoria Public Library', 'Curling at Victoria Curling Club'],
          },
          {
            label: 'Sunday 13 Dec',
            weather: 'Drizzle, 6° / 4°',
            items: ['Downtown Community Activity Centre', 'A game at Victoria Centre Arena'],
          },
        ],
        notes: ['No statutory holidays this weekend.', '1 USD = 1.42 CAD.', 'Pack a rain shell.'],
      },
    },
    {
      type: 'message',
      at: after(900),
      id: 'm7',
      role: 'assistant',
      text: 'Your weekend: overcast Saturday, drizzly Sunday, no holidays, C$1.42 to the dollar, five places within 3 km, and a 3-second teaser. I used six services from four registries and spent $0.15 of $2.00; the Apify run was blocked before it could charge anything.',
    },
  ];
};

/** A recorded session: an agent plans a weekend in Victoria, BC on $2, across four registries. */
export const scenario: readonly DemoEvent[] = makeScenario();
