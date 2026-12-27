//
// Copyright 2026 DXOS.org
//

import * as LanguageModel from 'effect/ai/LanguageModel';
import type * as Prompt from 'effect/ai/Prompt';
import * as Effect from 'effect/Effect';
import * as Layer from 'effect/Layer';

import { EVAL_TOOL_NAME } from '@dxos/agent-code-mode';
import { ScriptedLanguageModel } from '@dxos/ai/testing';

/** What the demo's agent may spend. */
export const BUDGET_USD = 2;

/** The name of the plan document the agent writes. */
export const PLAN_NAME = 'Weekend in Victoria, BC';

/** The chat's name, distinct from the plan's so the navtree tells them apart. */
export const CHAT_NAME = 'Victoria trip planning';

/** The name of the clip file the agent saves. */
export const CLIP_NAME = 'victoria-teaser.mp4';

/** A turn's pause before it answers, so the chat reads as a conversation rather than a burst. */
const THINKING = '1200 millis';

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

export const SCRAPE = `// Run the cheapest places scraper
const found = yield* ServiceBroker.search({ text: 'google maps scraper', limit: 5 });
const actors = found.services.filter((service) => service.metadata.title === 'Google Maps Scraper');
yield* print(actors.map((actor) => \`\${actor.key}: $\${actor.metadata.pricing.primaryEventUsd} per \${actor.metadata.pricing.primaryEvent}\`).join('\\n'));
const cheapest = actors.toSorted((left, right) => left.metadata.pricing.primaryEventUsd - right.metadata.pricing.primaryEventUsd)[0];
const { startUsd = 0, primaryEventUsd } = cheapest.metadata.pricing;
const [scraper] = yield* ServiceBroker.query(cheapest.key);
const client = yield* scraper;
const places = yield* client.run({ searchStringsArray: ['attractions'], locationQueries: ['Victoria, BC'], maxCrawledPlacesPerSearch: 10 });
yield* print([
  \`\${places.length} places for $\${(startUsd + primaryEventUsd * places.length).toFixed(3)}\`,
  ...places.map((place) => \`\${place.title} (\${place.totalScore}★) — \${place.address}\`),
].join('\\n'));`;

export const FORECAST = `// Find a free weather forecast
const found = yield* ServiceBroker.search({ text: 'weather', limit: 5 });
yield* print(found.services.map((service) => \`\${service.host}: \${service.metadata.title}\`).join('\\n'));
const listing = found.services.find((service) => service.methods.includes('forecast') && service.metadata.pricing?.free);
const [weather] = yield* ServiceBroker.query(listing.key);
const client = yield* weather;
const forecast = yield* client.forecast({ latitude: 48.4284, longitude: -123.3656, daily: 'weather_code', timezone: 'America/Vancouver' });
yield* print(forecast.days.map((day) => \`\${day.date}: \${day.conditions}, \${day.temperature_min}–\${day.temperature_max} °C\`).join('\\n'));`;

// Generate and save are one program: variables do not survive between \`eval\` calls.
export const TEASER = `// Make a teaser within budget and save it in the space as a file
const generators = yield* ServiceBroker.query('org.dxos.service.studio.videoGenerator', Filter.props({ pricePerSecond: Filter.lte(0.03) }));
yield* print(generators.map((generator) => \`\${generator.metadata.name}: $\${generator.metadata.pricePerSecond} per second\`).join('\\n'));
const cheapest = generators.toSorted((left, right) => left.metadata.pricePerSecond - right.metadata.pricePerSecond)[0];
const generator = yield* cheapest;
const clip = yield* generator.generate({ prompt: 'Victoria, BC harbour at dusk, float planes and the lit Parliament Buildings, cinematic', duration: 3, resolution: '720p' });
yield* print(\`clip by \${clip.model}: \${clip.duration} s for $\${clip.cost}\`);
const EnableSkills = yield* Database.resolve('dxn:org.dxos.operation.assistantToolkit.enableSkills');
yield* Operation.invoke(EnableSkills, { keys: ['org.dxos.skill.file'] });
const CreateFile = yield* Database.resolve('dxn:org.dxos.operation.file.createFromSource');
const source = clip.url.startsWith('data:')
  ? { type: 'base64', mediaType: clip.contentType, data: clip.url.slice(clip.url.indexOf(',') + 1) }
  : { type: 'http', url: clip.url };
const { object: file } = yield* Operation.invoke(CreateFile, { source, name: '${CLIP_NAME}' });
const { db } = yield* Database.Service;
yield* print(\`saved file ${CLIP_NAME} as echo://\${db.spaceId}/\${file.id}\`);`;

/** The program that writes the plan, with the document's text composed from what the earlier programs printed. */
export const writePlan = (content: string) => `// Write the plan into a document
const EnableSkills = yield* Database.resolve('dxn:org.dxos.operation.assistantToolkit.enableSkills');
yield* Operation.invoke(EnableSkills, { keys: ['org.dxos.skill.markdown'] });
const Create = yield* Database.resolve('dxn:org.dxos.operation.markdown.create');
const { id } = yield* Operation.invoke(Create, { name: ${JSON.stringify(PLAN_NAME)}, content: ${JSON.stringify(content)} });
const { db } = yield* Database.Service;
yield* print(\`created document echo://\${db.spaceId}/\${id}\`);`;

/** The object a program saved, by the URI it printed. */
const savedUri = (made: string | undefined): string | undefined => match(made, /^saved file \S+ as (echo:\/\/\S+)$/m);
const createdUri = (written: string | undefined): string | undefined =>
  match(written, /^created document (echo:\/\/\S+)$/m);

/** A Markdown link to an object, which the chat and the editor render as the object's pill. */
export const objectLink = (label: string, uri: string): string => `[${label.replace(/[[\]\\]/g, '\\$&')}](${uri})`;

/** A place line the scraper program printed: `title (score★) — address`. */
export type PlaceLine = { readonly title: string; readonly score: string; readonly address: string };

/** The places a scraper run printed, after its count line. */
export const scrapedPlaces = (scraped: string | undefined): PlaceLine[] =>
  [...(scraped ?? '').matchAll(/^(.+) \(([\d.]+)★\) — (.+)$/gm)].map(([, title, score, address]) => ({
    title,
    score,
    address,
  }));

/** The forecast lines a weather program printed: `YYYY-MM-DD: conditions, min–max °C`. */
export const forecastLines = (forecasted: string | undefined): string[] =>
  (forecasted ?? '').split('\n').filter((line) => /^\d{4}-\d{2}-\d{2}: /.test(line));

/** What the run spent so far, from the scraper's and the clip's own lines. */
export const spentOf = (scraped: string | undefined, made: string | undefined): number =>
  Number(match(scraped, /^\d+ places for \$([\d.]+)/m) ?? 0) +
  Number(match(made, /^clip by [^:]+: .* for \$([\d.]+)/m) ?? 0);

/** The plan document, in Markdown: the weekend's forecast, the places as a table, the teaser and the spend. */
export const planMarkdown = ({
  scraped,
  forecasted,
  made,
}: {
  scraped?: string;
  forecasted?: string;
  made?: string;
}): string => {
  const places = scrapedPlaces(scraped);
  const clip = match(made, /^clip by ([^:]+):/m);
  const saved = savedUri(made);
  return [
    `# ${PLAN_NAME}`,
    '',
    '_Planned by a scripted model over mock services; nothing was billed._',
    '',
    '## Weather',
    '',
    ...forecastLines(forecasted).map((line) => `- ${line}`),
    '',
    '## Places',
    '',
    '| Place | Rating | Address |',
    '| --- | --- | --- |',
    ...places.map(({ title, score, address }) => `| ${title} | ${score}★ | ${address} |`),
    '',
    '## Teaser',
    '',
    clip
      ? saved
        ? `${objectLink(CLIP_NAME, saved)}, made by ${clip}, is saved in this space.`
        : `${CLIP_NAME} was made by ${clip}, but saving it in this space failed.`
      : 'No teaser was made.',
    '',
    `Spent $${spentOf(scraped, made).toFixed(3)} of the $${BUDGET_USD} budget.`,
  ].join('\n');
};

/** One `eval` call with a program and the title the chat shows for it, and what the model says before it. */
const step = (say: string, title: string, code: string): ScriptedLanguageModel.ScriptedTurn => ({
  parts: [ScriptedLanguageModel.text(say), ScriptedLanguageModel.toolCall(EVAL_TOOL_NAME, { title, code })],
  delay: THINKING,
});

const say = (text: string): ScriptedLanguageModel.ScriptedTurn => ({
  parts: [ScriptedLanguageModel.text(text)],
  delay: THINKING,
});

/**
 * The scripted model of the mocked Composer demo: four programs, each written after reading what the last one printed,
 * then the answer. Only the model is scripted here; every program runs through the real `eval` tool, broker and
 * operations, against the demo plugin's mock registries and video generator.
 */
export const generate: ScriptedLanguageModel.ScriptedTurnGenerator = (request) => {
  // The side calls Composer's harness makes outside the conversation.
  if (request.tools.length === 0) {
    return say(CHAT_NAME);
  }
  if (ScriptedLanguageModel.promptIncludes('Reply with exactly one word')(request)) {
    return say('stop');
  }

  const [scraped, forecasted, made, written] = toolResults(request.prompt);
  const places = scrapedPlaces(scraped);
  switch (toolResults(request.prompt).length) {
    case 0:
      return step(
        "I'll find a places scraper through the service broker and run the cheapest one.",
        'Find places to visit',
        SCRAPE,
      );
    case 1: {
      const cost = match(scraped, /^\d+ places for \$([\d.]+)/m);
      if (cost === undefined) {
        return say('The scraper did not answer, so I stop here; nothing was charged.');
      }
      return step(
        `${places.length} places for $${cost}, among them ${places
          .slice(0, 2)
          .map(({ title }) => title)
          .join(' and ')}. Now the weekend weather, from a free source.`,
        'Forecast the weekend weather',
        FORECAST,
      );
    }
    case 2:
      return step(
        'A 3-second teaser from the cheapest video generator under $0.03 a second, saved to the space as a file.',
        'Make a teaser clip',
        TEASER,
      );
    case 3: {
      const clip = savedUri(made);
      return step(
        `${clip ? `Saved ${objectLink(CLIP_NAME, clip)}. ` : ''}Writing the plan into a document.`,
        'Write the plan',
        writePlan(planMarkdown({ scraped, forecasted, made })),
      );
    }
    default: {
      const plan = createdUri(written);
      const clip = savedUri(made);
      return say(
        [
          `Here is your weekend in Victoria, BC:`,
          '',
          ...forecastLines(forecasted).map((line) => `- ${line}`),
          '',
          `Top places: ${places
            .slice(0, 5)
            .map(({ title }) => title)
            .join(', ')}.`,
          '',
          plan ? `The plan is ${objectLink(PLAN_NAME, plan)}.` : 'No plan was written.',
          clip ? `The teaser is ${objectLink(CLIP_NAME, clip)}.` : 'No teaser was made.',
          '',
          `Spent $${spentOf(scraped, made).toFixed(2)} of the $${BUDGET_USD} budget.`,
        ].join('\n'),
      );
    }
  }
};

/** One model shared by every resolution; the generator keeps no cursor, so the share only saves rebuilding it. */
const model = Effect.runSync(Effect.cached(ScriptedLanguageModel.makeScriptedLanguageModel(generate)));

export const makeScriptedModel = () => Effect.succeed(Layer.effect(LanguageModel.LanguageModel, model));
