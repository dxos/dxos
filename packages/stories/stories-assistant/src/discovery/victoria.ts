//
// Copyright 2026 DXOS.org
//

import type * as Prompt from 'effect/ai/Prompt';

import { EVAL_TOOL_NAME } from '@dxos/agent-code-mode';
import { ScriptedLanguageModel } from '@dxos/ai/testing';

import { type AnsweredCall } from './instrument.ts';
import { type Artifact } from './types.ts';

/** What the demo's agent may spend. */
export const BUDGET_USD = 2;

/** The request the demo opens on. */
export const PROMPT =
  'Plan a weekend in Victoria, BC for me. Find what you need through the service broker, spend under $2, ' +
  'and make a 3-second teaser clip if one fits the budget.';

/** A turn's pause before it answers, so the chat reads as a conversation rather than a burst. */
const THINKING = '1200 millis';

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const textOf = (value: unknown): string => (typeof value === 'string' ? value : JSON.stringify(value));

/** The text of every tool result the conversation holds, oldest first. */
const toolResults = (prompt: Prompt.Prompt): string[] =>
  prompt.content.flatMap((message) =>
    message.role === 'tool'
      ? message.content.flatMap((part) => (part.type === 'tool-result' ? [textOf(part.result)] : []))
      : [],
  );

const match = (text: string | undefined, pattern: RegExp): string | undefined => pattern.exec(text ?? '')?.[1];

//
// The programs, one per step. Each finds what it calls through the broker and prints only what the next step reads.
//

const locate = `// Locate Victoria
const found = yield* ServiceBroker.search({ text: 'geocoder', limit: 3 });
yield* print(found.services.map((service) => \`\${service.host}: \${service.metadata.title}\`).join('\\n'));
const listing = found.services.find((service) => service.methods.includes('getAddresses'));
const [geocoder] = yield* ServiceBroker.query(listing.key);
const client = yield* geocoder;
const place = yield* client.getAddresses({ outputFormat: 'json', addressString: 'Victoria, BC', maxResults: 1 });
const [longitude, latitude] = place.features[0].geometry.coordinates;
yield* print(\`\${place.features[0].properties.fullAddress} is at \${latitude}, \${longitude}\`);`;

const forecast = (latitude: string, longitude: string) => `// Find a weather forecast
const found = yield* ServiceBroker.search({ text: 'weather', limit: 3 });
yield* print(found.services.map((service) => \`\${service.host}: \${service.metadata.title} (\${service.methods.length} methods)\`).join('\\n'));
const listing = found.services.find((service) => service.methods.includes('dailyForecast'));
const [weather] = yield* ServiceBroker.query(listing.key);
const client = yield* weather;
const forecast = yield* client.dailyForecast({ latitude: ${latitude}, longitude: ${longitude}, forecast_days: 7, timezone: 'America/Vancouver' });
const weekend = forecast.days.filter((day) => [0, 6].includes(new Date(\`\${day.date}T12:00\`).getDay()));
yield* print(weekend.map((day) => \`\${day.date}: \${day.conditions}, \${day.temperature_min}–\${day.temperature_max} °C\`).join('\\n'));`;

const holidaysAndRate = (dates: readonly string[]) => `// Check holidays and the CAD rate
const [holidays] = yield* ServiceBroker.query('apis.guru/canada-holidays.ca');
const calendar = yield* holidays;
const { province } = yield* calendar.province({ provinceId: 'BC', year: ${dates[0]?.slice(0, 4) ?? '2026'} });
const weekend = province.holidays.filter((holiday) => ${JSON.stringify(dates)}.includes(holiday.observedDate));
yield* print(weekend.length === 0 ? 'No BC holiday that weekend' : weekend.map((holiday) => holiday.nameEn).join(', '));
const [rates] = yield* ServiceBroker.query('apis.guru/exchangerate-api.com');
const exchange = yield* rates;
const latest = yield* exchange.getLatest({ base_currency: 'USD' });
yield* print(\`1 USD = \${latest.rates.CAD} CAD on \${latest.date}\`);`;

const scrape = `// Run the cheapest places scraper
const found = yield* ServiceBroker.search({ text: 'google maps scraper', limit: 5 });
const actors = found.services.filter((service) => service.metadata.title === 'Google Maps Scraper');
yield* print(actors.map((actor) => \`\${actor.key}: $\${actor.metadata.pricing.primaryEventUsd} per \${actor.metadata.pricing.primaryEvent}\`).join('\\n'));
const cheapest = actors.toSorted((left, right) => left.metadata.pricing.primaryEventUsd - right.metadata.pricing.primaryEventUsd)[0];
const { startUsd = 0, primaryEventUsd } = cheapest.metadata.pricing;
const [scraper] = yield* ServiceBroker.query(cheapest.key);
const client = yield* scraper;
const run = yield* Effect.match(client.run({ searchStringsArray: ['attractions'], locationQueries: ['Victoria, BC'], maxCrawledPlacesPerSearch: 10 }), {
  onSuccess: (places) => [
    \`\${places.length} places for $\${(startUsd + primaryEventUsd * places.length).toFixed(3)}\`,
    ...places.map((place) => \`\${place.title} (\${place.totalScore}★)\`),
  ].join('\\n'),
  onFailure: (error) => \`run failed: \${error.message.split(': {')[0]}\`,
});
yield* print(run);`;

const places = (latitude: string, longitude: string) => `// Find places nearby for free
const [geocoder] = yield* ServiceBroker.query('apis.guru/gov.bc.ca:geocoder');
const client = yield* geocoder;
const near = yield* client.getOccupantsNear({ outputFormat: 'json', point: '${longitude},${latitude}', tags: 'attraction', maxDistance: 3000, maxResults: 8 });
yield* print(near.features.map((feature) => feature.properties.occupantName).join('\\n'));`;

const teaser = `// Make a teaser within budget
const generators = yield* ServiceBroker.query('org.dxos.service.studio.videoGenerator', Filter.props({ pricePerSecond: Filter.lte(0.03) }));
yield* print(generators.map((generator) => \`\${generator.metadata.name}: $\${generator.metadata.pricePerSecond} per second\`).join('\\n'));
const cheapest = generators.toSorted((left, right) => left.metadata.pricePerSecond - right.metadata.pricePerSecond)[0];
const generator = yield* cheapest;
const clip = yield* Effect.match(generator.generate({ prompt: 'Victoria, BC harbour at dusk, float planes and the lit Parliament Buildings, cinematic', duration: 3, resolution: '720p' }), {
  onSuccess: (video) => \`clip by \${cheapest.metadata.name}: \${video.duration} s for $\${video.cost}\`,
  onFailure: (error) => \`generate failed: \${error.message.split(': {')[0]}\`,
});
yield* print(clip);`;

/** One `eval` call with a program and the title the chat shows for it, and what the model says before it. */
const step = (say: string, title: string, code: string): ScriptedLanguageModel.ScriptedTurn => ({
  parts: [ScriptedLanguageModel.text(say), ScriptedLanguageModel.toolCall(EVAL_TOOL_NAME, { title, code })],
  delay: THINKING,
});

const say = (text: string): ScriptedLanguageModel.ScriptedTurn => ({
  parts: [ScriptedLanguageModel.text(text)],
  delay: THINKING,
});

/** The places a scraper run printed, after its count line; none when the run failed. */
const scrapedPlaces = (scraped: string | undefined): string[] => {
  const lines = (scraped ?? '').split('\n');
  const counted = lines.findIndex((line) => /^\d+ places for \$/.test(line));
  return counted < 0 ? [] : lines.slice(counted + 1).filter((line) => / \(.*★\)$/.test(line));
};

const TEASER_SAY = 'Now a 3-second teaser, from the cheapest video generator the app offers under $0.03 a second.';

/**
 * The model of the scripted story: it plans the weekend in five programs, each written after reading what the last one
 * printed, so its words follow what the services really answered. A scraper run that fails adds a program that finds
 * places from a free source instead. Only the model is scripted; every program runs through the real `eval` tool,
 * broker, registries and services.
 */
export const victoriaModel: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => {
  // The side calls Composer's harness makes outside the conversation.
  if (request.tools.length === 0) {
    return say('Weekend in Victoria');
  }
  if (ScriptedLanguageModel.promptIncludes('Reply with exactly one word')(request)) {
    return say('stop');
  }

  const results = toolResults(request.prompt);
  const [located, forecasted, checked, scraped] = results;
  const [, latitude, longitude] = /is at (-?[\d.]+), (-?[\d.]+)/.exec(located ?? '') ?? [];
  const dates = [...(forecasted ?? '').matchAll(/(\d{4}-\d{2}-\d{2}): /g)].map(([, date]) => date);
  const scrapedCost = match(scraped, /^\d+ places for \$([\d.]+)/m);
  const attractions = scrapedPlaces(scraped).map((line) => line.replace(/ \(.*\)$/, ''));
  // A failed run is followed by the free geocoder, so the teaser comes one program later.
  const fellBack = scrapedCost === undefined;
  const made = results[fellBack ? 5 : 4];

  const answer = () => {
    const named = fellBack
      ? (results[4] ?? '').split('\n').filter((line) => line.trim() && !line.startsWith('['))
      : attractions;
    const clip = match(made, /clip by ([^:]+):/);
    const clipCost = clip ? Number(match(made, /for \$([\d.]+)/) ?? 0) : 0;
    const refusal = match(made, /generate failed: (.+)/);
    const spent = Number(scrapedCost ?? 0) + clipCost;
    return say(
      [
        `Here is your weekend in Victoria, BC (${dates.join(' and ') || 'Saturday and Sunday'}):`,
        '',
        ...(forecasted ?? '')
          .split('\n')
          .filter((line) => /^\d{4}-/.test(line))
          .map((line) => `- ${line}`),
        '',
        `${fellBack ? 'Places within 3 km' : 'Top attractions'}: ${named.slice(0, 5).join(', ')}.`,
        '',
        clip
          ? `The teaser is made by ${clip}; it is in the artifacts.`
          : `No teaser: the video generator was refused${refusal ? ` (${refusal})` : ''}, so nothing was charged for it.`,
        '',
        `Spent $${spent.toFixed(2)} of the $${BUDGET_USD} budget.`,
      ].join('\n'),
    );
  };

  switch (results.length) {
    case 0:
      return step(
        "I'll find each piece through the service broker, starting with a free geocoder for Victoria.",
        'Locate Victoria',
        locate,
      );
    case 1:
      if (latitude === undefined || longitude === undefined) {
        return say('The geocoder did not give me a position for Victoria, so I stop here.');
      }
      return step(
        `Victoria is at ${latitude}, ${longitude}. Next, a weather forecast for the weekend, from whichever registry has one.`,
        'Forecast the weekend weather',
        forecast(latitude, longitude),
      );
    case 2:
      return step(
        `The weekend is ${dates.join(' and ') || 'next Saturday and Sunday'}. I'll check BC holidays and the rate to Canadian dollars.`,
        'Check holidays and the exchange rate',
        holidaysAndRate(dates),
      );
    case 3: {
      const rate = match(checked, /1 USD = ([\d.]+) CAD/);
      return step(
        `${rate ? `1 USD buys ${rate} CAD. ` : ''}For places to visit, I'll run the cheapest Google Maps scraper on the Apify Store, capped at 10 places.`,
        'Find places to visit',
        scrape,
      );
    }
    case 4: {
      if (fellBack) {
        const reason = match(scraped, /run failed: (.+)/);
        return step(
          `The Apify run failed${reason ? ` (${reason})` : ''}, so nothing was charged. I fall back to the free BC geocoder for attractions nearby.`,
          'Find attractions nearby',
          places(latitude ?? '', longitude ?? ''),
        );
      }
      return step(
        `Apify found ${attractions.length} attractions for $${scrapedCost}, among them ${attractions.slice(0, 2).join(' and ')}. ${TEASER_SAY}`,
        'Make a teaser clip',
        teaser,
      );
    }
    case 5:
      return fellBack ? step(TEASER_SAY, 'Make a teaser clip', teaser) : answer();
    default:
      return answer();
  }
};

const rowsOf = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const stringOf = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';

/** What the demo shows beside the chat for a call that answered: a forecast, the places, the clip. */
export const victoriaArtifacts = ({ id, info, method, result }: AnsweredCall): readonly Artifact[] => {
  // An Apify run answers with its dataset, one item per place.
  if (method === 'run' && Array.isArray(result)) {
    return [
      {
        kind: 'table',
        id,
        title: 'Attractions',
        serviceKey: info.key,
        columns: ['Place', 'Rating'],
        rows: result.flatMap((place) =>
          isRecord(place)
            ? [[stringOf(place.title), place.totalScore === undefined ? '' : `${stringOf(place.totalScore)}★`]]
            : [],
        ),
      },
    ];
  }
  if (!isRecord(result)) {
    return [];
  }
  switch (method) {
    case 'dailyForecast':
      return [
        {
          kind: 'table',
          id,
          title: 'Forecast',
          serviceKey: info.key,
          columns: ['Day', 'Conditions', '°C', 'Rain'],
          rows: rowsOf(result.days).flatMap((day) =>
            isRecord(day)
              ? [
                  [
                    stringOf(day.date),
                    stringOf(day.conditions),
                    `${stringOf(day.temperature_min)}–${stringOf(day.temperature_max)}`,
                    `${stringOf(day.precipitation_probability_max)}%`,
                  ],
                ]
              : [],
          ),
        },
      ];
    case 'getOccupantsNear':
      return [
        {
          kind: 'table',
          id,
          title: 'Places nearby',
          serviceKey: info.key,
          columns: ['Place'],
          rows: rowsOf(result.features).flatMap((feature) =>
            isRecord(feature) && isRecord(feature.properties) ? [[stringOf(feature.properties.occupantName)]] : [],
          ),
        },
      ];
    case 'generate':
      return typeof result.url === 'string'
        ? [
            {
              kind: 'clip',
              id,
              title: 'Victoria teaser',
              seconds: typeof result.duration === 'number' ? result.duration : 0,
              src: result.url,
              serviceKey: info.key,
            },
          ]
        : [];
    default:
      return [];
  }
};
