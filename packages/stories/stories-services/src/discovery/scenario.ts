//
// Copyright 2026 DXOS.org
//

import { type DemoEvent, type ServiceListing } from './types.ts';

// Recorded from a `dx eval` run on 2026-12-08: six scripts against a space whose broker composed APIs.guru, the MCP
// registry, the Apify Store and the services of Composer's enabled plugins. Keys, methods, script sources and output lines are that
// run's, trimmed; registry counts are each registry's `size` at the time. The clip is a stand-in: Cloudflare refused
// the real generation for billing (code 2021), so its artifact is a placeholder and its cost is 3 s at the chosen
// generator's listed $0.02 / s.

export const BUDGET_USD = 2;

export const PROMPT =
  'Plan a weekend in Victoria, BC for under $2: find the weather, any holidays, the CAD rate, a few places to visit, and make a 3-second teaser clip.';

export const REGISTRIES = {
  apisGuru: { id: 'apis.guru', name: 'APIs.guru', site: 'apis.guru', count: 2_529, exact: true },
  apify: { id: 'apify.com', name: 'Apify Store', site: 'apify.com/store', count: 133_122, exact: true },
  mcp: {
    id: 'registry.modelcontextprotocol.io',
    name: 'MCP Registry',
    site: 'registry.modelcontextprotocol.io',
    count: 2_962,
    exact: false,
  },
  composer: { id: 'composer', name: 'Composer Plugin Registry', site: 'enabled plugins', count: 29, exact: true },
} as const;

/** Its definition declares an optional key; every call in the run was made without one. */
const geocoder: ServiceListing = {
  key: 'apis.guru/gov.bc.ca:geocoder',
  registry: 'apis.guru',
  title: 'Geocoder REST API',
  description: 'Address cleaning, geocoding, reverse geocoding and proximity search for British Columbia.',
  methods: [
    'GET /addresses.{outputFormat}',
    'GET /intersections/near.{outputFormat}',
    'GET /intersections/nearest.{outputFormat}',
    'GET /intersections/within.{outputFormat}',
    'GET /intersections/{intersectionID}.{outputFormat}',
    'GET /occupants/addresses.{outputFormat}',
    'GET /occupants/near.{outputFormat}',
    'GET /occupants/nearest.{outputFormat}',
    'GET /occupants/within.{outputFormat}',
    'GET /occupants/{occupantID}.{outputFormat}',
    'GET /parcels/pids/{siteID}.{outputFormat}',
    'GET /sites/near.{outputFormat}',
    'GET /sites/nearest.{outputFormat}',
    'GET /sites/within.{outputFormat}',
    'GET /sites/{siteID}.{outputFormat}',
    'GET /sites/{siteID}/subsites.{outputFormat}',
  ],
  auth: 'none',
};

const weather: ServiceListing = {
  key: 'registry.modelcontextprotocol.io/ai.sidetrip.connect/weather',
  registry: 'registry.modelcontextprotocol.io',
  title: 'Sidetrip Weather',
  description: 'Live forecasts and air quality for any place on earth. Demo by Sidetrip Connect. No API key.',
  methods: ['geocode_place', 'current_weather', 'daily_forecast', 'hourly_forecast', 'air_quality'],
  auth: 'none',
};

const holidays: ServiceListing = {
  key: 'apis.guru/canada-holidays.ca',
  registry: 'apis.guru',
  title: 'Canada Holidays API',
  description: 'All 31 public holidays for all 13 provinces and territories in Canada, including federal holidays.',
  methods: ['Root', 'Holidays', 'Holiday', 'Provinces', 'Province', 'Spec'],
  auth: 'none',
};

const rates: ServiceListing = {
  key: 'apis.guru/exchangerate-api.com',
  registry: 'apis.guru',
  title: 'ExchangeRate-API',
  description: 'The latest currency exchange rates; free and unlimited.',
  methods: ['GET /latest/{base_currency}'],
  auth: 'none',
};

const scraper: ServiceListing = {
  key: 'apify.com/epctex/google-maps-scraper',
  registry: 'apify.com',
  title: 'Google Maps Scraper',
  description: 'Places data from Google Maps, searched by keyword or location, with reviews.',
  methods: ['run'],
  pricing: 'free actor; runs billed to the space’s Apify account',
  auth: 'token',
};

const video: ServiceListing = {
  key: 'org.dxos.service.studio.videoGenerator#pruna/p-video',
  registry: 'composer',
  title: 'P-Video (Pruna AI)',
  description: 'Text-to-video on Cloudflare AI, provided in this space by plugin-cloudflare-ai.',
  methods: ['generate'],
  pricing: '$0.02 / second',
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
  "const found = yield* ServiceBroker.search({ text: 'geocoder british columbia', limit: 3 });",
  "yield* print(found.services.map((info) => `${info.key} · ${info.host} · ${info.metadata.title}`).join('\\n'));",
  "yield* print('errors:', JSON.stringify(found.errors));",
  "const [geocoder] = yield* ServiceBroker.query('apis.guru/gov.bc.ca:geocoder');",
  "yield* print('methods:', geocoder.info.methods.join(', '));",
  'const client = yield* geocoder;',
  "const place = yield* client['GET /addresses.{outputFormat}']({ outputFormat: 'json', addressString: 'Victoria BC', maxResults: 1 });",
  'const feature = place.features[0];',
  "yield* print('place:', feature.properties.fullAddress, '·', feature.properties.matchPrecision, '· score', feature.properties.score);",
  "yield* print('coordinates:', JSON.stringify(feature.geometry.coordinates));",
].join('\n');

const SCRIPT_2 = [
  "const found = yield* ServiceBroker.search({ text: 'weather', limit: 5 });",
  "yield* print(found.services.map((info) => `${info.key} · ${info.metadata.auth ?? 'keyless'}`).join('\\n'));",
  "yield* print('errors:', JSON.stringify(found.errors));",
  "const [weather] = yield* ServiceBroker.query('registry.modelcontextprotocol.io/ai.sidetrip.connect/weather');",
  "yield* print('methods:', weather.info.methods.join(', '));",
  'const client = yield* weather;',
  'const forecast = yield* client.daily_forecast({ latitude: 48.4283, longitude: -123.3647, days: 7 });',
  'yield* print(forecast.summary);',
  "const weekend = forecast.days.filter((day) => day.date === '2026-12-12' || day.date === '2026-12-13');",
  "yield* print(weekend.map((day) => `${day.date} · ${day.conditions} · ${day.temperature_max}° / ${day.temperature_min}° · ${day.precipitation_probability_max}%`).join('\\n'));",
].join('\n');

const SCRIPT_3 = [
  "const [calendar] = yield* ServiceBroker.query('apis.guru/canada-holidays.ca');",
  'const holidays = yield* calendar;',
  "const province = yield* holidays.Province({ provinceId: 'BC', year: 2026 });",
  "const upcoming = province.province.holidays.filter((holiday) => holiday.date >= '2026-12-08');",
  "yield* print('BC holidays from 2026-12-08:', upcoming.map((holiday) => `${holiday.nameEn} ${holiday.date}`).join(', '));",
  "const weekend = upcoming.filter((holiday) => holiday.date >= '2026-12-12' && holiday.date <= '2026-12-13');",
  "yield* print('this weekend:', weekend.length);",
  "const [exchange] = yield* ServiceBroker.query('apis.guru/exchangerate-api.com');",
  'const rates = yield* exchange;',
  "const latest = yield* rates['GET /latest/{base_currency}']({ base_currency: 'USD' });",
  "yield* print('1 USD =', latest.rates.CAD, 'CAD', `(${latest.date ?? latest.time_last_update_utc})`);",
].join('\n');

const SCRIPT_4 = [
  "const found = yield* ServiceBroker.search({ text: 'google maps scraper', limit: 5 });",
  "const scrapers = found.services.filter((info) => info.host === 'apify.com');",
  "yield* print(scrapers.map((info) => `${info.key} · ${info.metadata.pricingModel} · ${info.metadata.priceUsd} USD`).join('\\n'));",
  "const cheap = yield* ServiceBroker.search({ text: 'google maps scraper', limit: 5, filter: Filter.props({ priceUsd: Filter.lte(0.002) }) });",
  "const scraper = cheap.services.find((info) => info.host === 'apify.com');",
  "yield* print('chosen:', scraper.key, '·', JSON.stringify(scraper.metadata.pricing));",
  'const [actor] = yield* ServiceBroker.query(scraper.key);',
  'const client = yield* actor;',
  "const refused = yield* Effect.flip(client.run({ searchStringsArray: ['attractions'], locationQuery: 'Victoria, BC', maxCrawledPlacesPerSearch: 20 }));",
  "yield* print(refused._tag + ':', refused.message);",
].join('\n');

const SCRIPT_5 = [
  "const [geocoder] = yield* ServiceBroker.query('apis.guru/gov.bc.ca:geocoder');",
  'const client = yield* geocoder;',
  "const near = yield* client['GET /occupants/near.{outputFormat}']({ outputFormat: 'json', point: '-123.3647222,48.4283333', tags: 'attraction', maxDistance: 3000, maxResults: 8 });",
  "yield* print(near.features.length, 'attractions within 3 km');",
  "yield* print(near.features.map((feature) => `${feature.properties.occupantName} · ${feature.properties.fullAddress.split(' ** ').pop()}`).join('\\n'));",
].join('\n');

const SCRIPT_6 = [
  "const found = yield* ServiceBroker.search({ text: 'video generator', limit: 3 });",
  "yield* print(found.services.map((info) => `${info.key} · ${info.host}`).join('\\n'));",
  'const generators = yield* ServiceBroker.query(found.services[0].contract, Filter.props({ pricePerSecond: Filter.lte(0.05) }));',
  'const cheapest = generators.toSorted((a, b) => a.metadata.pricePerSecond - b.metadata.pricePerSecond)[0];',
  "yield* print(generators.length, 'generators at or under 0.05 USD/s; cheapest', cheapest.id, cheapest.metadata.pricePerSecond, 'USD/s');",
  'const generator = yield* cheapest;',
  "const prompt = 'Victoria Inner Harbour at dusk in light drizzle, Parliament lights, slow pan';",
  'const refused = yield* Effect.flip(generator.generate({ prompt, duration: 3 }));',
  "yield* print(refused._tag + ':', refused.message.slice(0, 300));",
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
    { type: 'registry-sized', at: after(120), registry: { ...REGISTRIES.composer } },
    { type: 'message', at: after(600), id: 'm1', role: 'user', text: PROMPT },
    {
      type: 'message',
      at: after(1_400),
      id: 'm2',
      role: 'assistant',
      text: 'I will locate Victoria first with the province’s own geocoder, then search every registry for a weather service I can call without a key.',
    },

    // 1. Geocode Victoria.
    { type: 'script-started', at: after(900), id: 's1', title: 'Locate Victoria', source: SCRIPT_1 },
    ...output('s1', [
      'apis.guru/gov.bc.ca:geocoder · apis.guru · Geocoder REST API',
      'apify.com/abotapi/housesigma-com · apify.com · HouseSigma Scraper - Canada Properties, Prices & Sold Data',
      'errors: []',
    ]),
    { type: 'service-discovered', at: after(300), service: geocoder },
    {
      type: 'service-call',
      at: after(420),
      key: geocoder.key,
      method: 'GET /addresses.{outputFormat}',
      scriptId: 's1',
      costUsd: 0,
    },
    ...output('s1', ['place: Victoria, BC · LOCALITY · score 68', 'coordinates: [-123.3647222,48.4283333]']),
    { type: 'script-finished', at: after(400), id: 's1', status: 'done' },

    // 2. Search for weather, then the keyless forecast.
    { type: 'script-started', at: after(900), id: 's2', title: 'Find weather, forecast', source: SCRIPT_2 },
    ...output('s2', [
      'apis.guru/visualcrossing.com:weather · none',
      'apis.guru/stormglass.io · apiKey',
      'registry.modelcontextprotocol.io/ai.precip/weather · none',
      'registry.modelcontextprotocol.io/ai.sidetrip.connect/weather · none',
      'registry.modelcontextprotocol.io/ca.weatherradar/canada-weather · none',
      'apify.com/xtracto/ventusky-weather-scraper · apiKey',
      'errors: []',
    ]),
    { type: 'service-discovered', at: after(200), service: weather },
    { type: 'service-call', at: after(900), key: weather.key, method: 'daily_forecast', scriptId: 's2', costUsd: 0 },
    ...output('s2', [
      'Daily forecast at 48.41939, -123.37453 (America/Vancouver): 2026-12-08 to 2026-12-14, 7 days.',
      '2026-12-12 · Overcast · 6.3° / 1.8° · 47%',
      '2026-12-13 · Moderate drizzle · 6.2° / 4.1° · 71%',
    ]),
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
      id: 'm3',
      role: 'assistant',
      text: 'Sidetrip’s weather server in the MCP registry is keyless: cool and drizzly. Next, the BC holidays and the USD→CAD rate, both keyless APIs in APIs.guru.',
    },

    // 3. Holidays and exchange rate.
    { type: 'script-started', at: after(900), id: 's3', title: 'Holidays, CAD rate', source: SCRIPT_3 },
    { type: 'service-discovered', at: after(200), service: holidays },
    { type: 'service-call', at: after(500), key: holidays.key, method: 'Province', scriptId: 's3', costUsd: 0 },
    ...output('s3', ['BC holidays from 2026-12-08: Christmas Day 2026-12-25', 'this weekend: 0']),
    { type: 'service-discovered', at: after(200), service: rates },
    {
      type: 'service-call',
      at: after(400),
      key: rates.key,
      method: 'GET /latest/{base_currency}',
      scriptId: 's3',
      costUsd: 0,
    },
    ...output('s3', ['1 USD = 1.42 CAD (2026-12-08)']),
    { type: 'script-finished', at: after(300), id: 's3', status: 'done' },
    {
      type: 'message',
      at: after(1_000),
      id: 'm4',
      role: 'assistant',
      text: 'No holiday crowds, and $1 buys C$1.42. For places, the Apify Store has Google Maps scrapers. I will filter them by price before running one.',
    },

    // 4. Choose an Apify scraper by price; the run fails without a token.
    { type: 'script-started', at: after(900), id: 's4', title: 'Google Maps scraper by price', source: SCRIPT_4 },
    ...output('s4', [
      'apify.com/epctex/google-maps-scraper · FREE · 0 USD',
      'apify.com/vortex_data/google-maps · PAY_PER_EVENT · 0.001 USD',
      'apify.com/boztek-ltd/google-maps-scraper · PAY_PER_EVENT · 0.0035 USD',
      'apify.com/compass/crawler-google-places · PAY_PER_EVENT · 0.004 USD',
      'apify.com/atomus/google-maps-scraper · PAY_PER_EVENT · 0.003 USD',
    ]),
    { type: 'service-discovered', at: after(200), service: scraper },
    ...output('s4', ['chosen: apify.com/epctex/google-maps-scraper · {"model":"FREE","free":true}']),
    {
      type: 'service-call',
      at: after(700),
      key: scraper.key,
      method: 'run',
      scriptId: 's4',
      costUsd: 0,
      error: 'Add an Apify access token to this space',
    },
    ...output('s4', [
      `ServiceCallError: Add an Apify access token to this space (an AccessToken with source 'apify.com') to run Apify actors.`,
    ]),
    {
      type: 'script-finished',
      at: after(200),
      id: 's4',
      status: 'failed',
      error: 'ServiceCallError: Add an Apify access token to this space',
    },
    {
      type: 'message',
      at: after(1_000),
      id: 'm5',
      role: 'assistant',
      text: 'The cheapest scraper is free, but this space holds no Apify token, so nothing ran and nothing was charged. I will fall back to the BC geocoder’s free occupant search.',
    },

    // 5. Free fallback for places.
    { type: 'script-started', at: after(900), id: 's5', title: 'Places nearby (free)', source: SCRIPT_5 },
    {
      type: 'service-call',
      at: after(600),
      key: geocoder.key,
      method: 'GET /occupants/near.{outputFormat}',
      scriptId: 's5',
      costUsd: 0,
    },
    ...output('s5', [
      '8 attractions within 3 km',
      'Downtown Community Activity Centre · 755 Pandora Ave, Victoria, BC',
      'Victoria Centre Arena Multiplex · 1925 Blanshard St, Victoria, BC',
      'Victoria Police Museum · 850 Caledonia Ave, Victoria, BC',
      'Greater Victoria Public Library · 735 Broughton St, Victoria, BC',
      'Victoria Curling Club · 1952 Quadra St, Victoria, BC',
      'YMCA/YWCA Victoria Downtown · 851 Broughton St, Victoria, BC',
      'The Maritime Museum of British Columbia · 744 Douglas St, Victoria, BC',
      'Court Services Headquarters · 850 Burdett Ave, Victoria, BC',
    ]),
    { type: 'script-finished', at: after(300), id: 's5', status: 'done' },
    {
      type: 'artifact-produced',
      at: after(200),
      artifact: {
        kind: 'table',
        id: 'places',
        title: 'Places nearby',
        columns: ['Place', 'Address'],
        rows: [
          ['The Maritime Museum of British Columbia', '744 Douglas St'],
          ['Victoria Police Museum', '850 Caledonia Ave'],
          ['Greater Victoria Public Library', '735 Broughton St'],
          ['Victoria Curling Club', '1952 Quadra St'],
          ['Victoria Centre Arena Multiplex', '1925 Blanshard St'],
        ],
        serviceKey: geocoder.key,
      },
    },
    {
      type: 'message',
      at: after(1_000),
      id: 'm6',
      role: 'assistant',
      text: 'Now the teaser. The Cloudflare AI plugin’s video generators are in the Composer Plugin Registry with a price per second; I will take the cheapest under $0.05 a second.',
    },

    // 6. The teaser clip from the local video generator (a stand-in: see the note at the top).
    { type: 'script-started', at: after(900), id: 's6', title: 'Teaser clip', source: SCRIPT_6 },
    ...output('s6', [
      'org.dxos.service.studio.videoGenerator#alibaba/hh1-t2v · local',
      'registry.modelcontextprotocol.io/ai.makeaivideo/video-generator · registry.modelcontextprotocol.io',
      'apify.com/pnda/ai-video-generator · apify.com',
    ]),
    { type: 'service-discovered', at: after(300), service: video },
    ...output('s6', ['8 generators at or under 0.05 USD/s; cheapest pruna/p-video 0.02 USD/s']),
    { type: 'service-call', at: after(1_400), key: video.key, method: 'generate', scriptId: 's6', costUsd: 0.06 },
    ...output('s6', ['clip: 3.0 s · 1280×720 · teaser.mp4']),
    { type: 'script-finished', at: after(300), id: 's6', status: 'done' },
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
            items: [
              'The Maritime Museum of British Columbia',
              'Victoria Police Museum',
              'Curling at Victoria Curling Club',
            ],
          },
          {
            label: 'Sunday 13 Dec',
            weather: 'Drizzle, 6° / 4°',
            items: ['Greater Victoria Public Library', 'A game at Victoria Centre Arena'],
          },
        ],
        notes: [
          'No statutory holidays this weekend; next is Christmas Day.',
          '1 USD = 1.42 CAD.',
          'Pack a rain shell.',
        ],
      },
    },
    {
      type: 'message',
      at: after(900),
      id: 'm7',
      role: 'assistant',
      text: 'Your weekend: overcast Saturday, drizzly Sunday, no holidays, C$1.42 to the dollar, eight places within 3 km, and a 3-second teaser. I used six services from four registries and spent $0.06 of $2.00; the Apify run was blocked before it could charge anything.',
    },
  ];
};

/** A recorded session: an agent plans a weekend in Victoria, BC on $2, across four registries. */
export const scenario: readonly DemoEvent[] = makeScenario();
