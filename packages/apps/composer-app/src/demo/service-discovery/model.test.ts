//
// Copyright 2026 DXOS.org
//

import * as Prompt from 'effect/ai/Prompt';
import * as Effect from 'effect/Effect';
import { describe, test } from 'vitest';

import { EVAL_TOOL_NAME } from '@dxos/agent-code-mode';
import { type ScriptedLanguageModel } from '@dxos/ai/testing';
import * as Budget from '@dxos/compute/Budget';
import * as ServiceBroker from '@dxos/compute/ServiceBroker';
import * as ServiceRegistry from '@dxos/compute/ServiceRegistry';
import * as EffectEx from '@dxos/effect/EffectEx';
import * as RecommendedServices from '@dxos/plugin-registry/RecommendedServices';

import { CHAT_NAME, CLIP_NAME, PLAN_NAME, SCRAPE, TEASER, generate, planMarkdown, scrapedPlaces } from './model.ts';
import { PLACES, weekendOf } from './places.ts';
import { APIFY, APIS_GURU, FORECAST, SCRAPER, answer, registries } from './registries.ts';
import * as Video from './video.ts';

const TOOLS = [EVAL_TOOL_NAME];

const user = (text: string) => ({ role: 'user' as const, content: [{ type: 'text' as const, text }] });
const call = (id: string, code: string) => ({
  role: 'assistant' as const,
  content: [{ type: 'tool-call' as const, id, name: EVAL_TOOL_NAME, params: { code }, providerExecuted: false }],
});
const result = (id: string, printed: string) => ({
  role: 'tool' as const,
  content: [{ type: 'tool-result' as const, id, name: EVAL_TOOL_NAME, isFailure: false, result: printed }],
});

/** What each program prints when run against the mock services. */
const SCRAPED = [
  `${APIFY}/${SCRAPER}: $0.004 per place-scraped`,
  '10 places for $0.047',
  ...PLACES.map((place) => `${place.title} (${place.totalScore}★) — ${place.address}`),
].join('\n');
const FORECASTED = [
  `${APIS_GURU}: Open-Meteo Weather Forecast`,
  '2026-12-12: Partly cloudy, 7–13 °C',
  '2026-12-13: Sunny, 6–14 °C',
].join('\n');
const CLIP_URI = 'echo://SPACE/CLIP';
const PLAN_URI = 'echo://SPACE/PLAN';
const MADE = [
  'Mock teaser model: $0.03 per second',
  'clip by mock/teaser: 3 s for $0.09',
  `saved file ${CLIP_NAME} as ${CLIP_URI}`,
].join('\n');

/** A request whose conversation holds the first `count` program results. */
const requestAfter = (count: number): ScriptedLanguageModel.ScriptedRequest => {
  const printed = [SCRAPED, FORECASTED, MADE, `created document ${PLAN_URI}`];
  const messages = [
    user('Plan a weekend in Victoria, BC'),
    ...printed.slice(0, count).flatMap((output, index) => [call(String(index), 'code'), result(String(index), output)]),
  ];
  return { system: '', text: '', prompt: Prompt.make(messages), tools: TOOLS };
};

const partsOf = (turn: ScriptedLanguageModel.ScriptedTurn) => ('parts' in turn ? turn.parts : []);

const codeOf = (turn: ScriptedLanguageModel.ScriptedTurn): string | undefined => {
  for (const part of partsOf(turn)) {
    if (part._tag === 'toolCall') {
      const input = part.input;
      return typeof input === 'object' && input !== null && 'code' in input && typeof input.code === 'string'
        ? input.code
        : undefined;
    }
  }
  return undefined;
};

const textOf = (turn: ScriptedLanguageModel.ScriptedTurn): string =>
  partsOf(turn)
    .flatMap((part) => (part._tag === 'text' && typeof part.text === 'string' ? [part.text] : []))
    .join('');

describe('service-discovery scene', () => {
  test('answers the side calls outside the conversation', ({ expect }) => {
    const title = generate({ system: '', text: '', prompt: Prompt.empty, tools: [] }, 0);
    expect(textOf(title)).toBe(CHAT_NAME);
    const nudge = generate({ ...requestAfter(0), text: 'Reply with exactly one word' }, 0);
    expect(textOf(nudge)).toBe('stop');
  });

  test('runs four programs, each after the last one answered, then answers', ({ expect }) => {
    expect(codeOf(generate(requestAfter(0), 0))).toBe(SCRAPE);
    expect(codeOf(generate(requestAfter(1), 1))).toContain('client.forecast(');
    expect(codeOf(generate(requestAfter(2), 2))).toBe(TEASER);
    const plan = codeOf(generate(requestAfter(3), 3));
    expect(plan).toContain('org.dxos.operation.markdown.create');
    expect(plan).toContain(JSON.stringify(PLAN_NAME));

    const final = generate(requestAfter(4), 4);
    expect(codeOf(final)).toBeUndefined();
    expect(textOf(final)).toContain('Spent $0.14 of the $2 budget.');
    // Links the chat renders as the objects' pills.
    expect(textOf(final)).toContain(`[${PLAN_NAME}](${PLAN_URI})`);
    expect(textOf(final)).toContain(`[${CLIP_NAME}](${CLIP_URI})`);
    expect(textOf(generate(requestAfter(3), 3))).toContain(`[${CLIP_NAME}](${CLIP_URI})`);
  });

  test('stops when the scraper did not answer', ({ expect }) => {
    const request = requestAfter(0);
    const failed = {
      ...request,
      prompt: Prompt.make([user('go'), call('0', 'code'), result('0', 'run failed')]),
    };
    expect(codeOf(generate(failed, 1))).toBeUndefined();
  });

  test('saves the clip through the base64 arm for a data URL', ({ expect }) => {
    expect(TEASER).toContain('org.dxos.operation.file.createFromSource');
    expect(TEASER).toContain("type: 'base64'");
    expect(TEASER).toContain(`name: '${CLIP_NAME}'`);
  });

  test('writes the places as a table in the plan', ({ expect }) => {
    const markdown = planMarkdown({ scraped: SCRAPED, forecasted: FORECASTED, made: MADE });
    expect(scrapedPlaces(SCRAPED)).toHaveLength(PLACES.length);
    expect(markdown).toContain('| Place | Rating | Address |');
    expect(markdown).toContain('| Butchart Gardens | 4.8★ | 800 Benvenuto Ave, Brentwood Bay |');
    expect(markdown).toContain('- 2026-12-12: Partly cloudy, 7–13 °C');
    expect(markdown).toContain('Spent $0.137 of the $2 budget.');
    expect(markdown).toContain(`[${CLIP_NAME}](${CLIP_URI}), made by mock/teaser`);
  });
});

const titleOf = (info: ServiceBroker.ServiceInfo): unknown =>
  typeof info.metadata === 'object' && info.metadata !== null && 'title' in info.metadata
    ? info.metadata.title
    : undefined;

describe('mock services', () => {
  test('list every recommended listing a registry holds, so the Services page opens on a full grid', async ({
    expect,
  }) => {
    const sources = registries();
    const keys = RecommendedServices.RECOMMENDED_KEYS.filter((key) =>
      sources.some((registry) => ServiceRegistry.nameOf(registry.id, key) !== undefined),
    );
    expect(keys.length).toBeGreaterThanOrEqual(10);
    const broker = ServiceBroker.fromRegistries(sources);
    for (const key of keys) {
      const { services } = await EffectEx.runPromise(broker.search({ key }, {}));
      expect(services.map((info) => info.key)).toEqual([key]);
    }
  });

  test("the scripted programs' searches still find the services they call", async ({ expect }) => {
    const broker = ServiceBroker.fromRegistries(registries());
    const scrapers = await EffectEx.runPromise(broker.search({ text: 'google maps scraper', limit: 5 }, {}));
    expect(scrapers.services.filter((info) => titleOf(info) === 'Google Maps Scraper').map((info) => info.key)).toEqual(
      [ServiceRegistry.keyOf(APIFY, SCRAPER)],
    );
    const weather = await EffectEx.runPromise(broker.search({ text: 'weather', limit: 5 }, {}));
    const forecast = weather.services.find(
      (info) => info.methods.includes('forecast') && Budget.priceOf(info.metadata, {}, {}) === 0,
    );
    expect(forecast?.key).toBe(ServiceRegistry.keyOf(APIS_GURU, FORECAST));
  });

  test('the scraper reports its listed price for the places it returns', async ({ expect }) => {
    const [, , apify] = registries();
    const [listing] = await EffectEx.runPromise(apify.search({ key: `${APIFY}/${SCRAPER}` }, {}));
    let reported = 0;
    const places = await EffectEx.runPromise(
      answer(listing, 'run', { maxCrawledPlacesPerSearch: 10 }).pipe(
        Effect.provideService(Budget.CostReport, { report: (usd) => (reported += usd) }),
      ),
    );
    expect(places).toHaveLength(10);
    expect(reported).toBeCloseTo(0.047);
  });

  test('the forecast is free and names the coming weekend', async ({ expect }) => {
    const [apisGuru] = registries();
    const [info] = await EffectEx.runPromise(apisGuru.search({ key: ServiceRegistry.keyOf(APIS_GURU, FORECAST) }, {}));
    const today = new Date('2026-12-09T12:00:00Z');
    const forecast = await EffectEx.runPromise(answer(info, 'forecast', {}, today));
    expect(JSON.stringify(forecast)).toContain('2026-12-12');
    expect(weekendOf(today)).toEqual(['2026-12-12', '2026-12-13']);
    expect(Budget.priceOf(info.metadata, {}, forecast)).toBe(0);
  });

  test('other listings answer nothing', async ({ expect }) => {
    const [, mcp] = registries();
    const [listing] = await EffectEx.runPromise(mcp.search({}, {}));
    const exit = await EffectEx.runPromise(Effect.exit(answer(listing, 'getForecast', {})));
    expect(exit._tag).toBe('Failure');
  });

  test('the video model returns the local clip at its listed price', async ({ expect }) => {
    const clip = await EffectEx.runPromise(Video.generate({ prompt: 'teaser', duration: 3 }));
    expect(clip.url.startsWith('data:video/mp4;base64,')).toBe(true);
    expect(clip.cost).toBeCloseTo(0.09);
    // The base64 arm of `file.createFromSource` takes at most 1 MB.
    expect((clip.url.length * 3) / 4).toBeLessThan(1024 * 1024);
  });
});
