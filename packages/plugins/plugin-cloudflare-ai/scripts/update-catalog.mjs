//
// Copyright 2026 DXOS.org
//

// Rebuilds src/catalog/catalog.json from Cloudflare's model docs, which publish each model's price and input schema
// but offer no catalog API for third-party models. Run: node scripts/update-catalog.mjs

import { writeFile } from 'node:fs/promises';

const DOCS = 'https://developers.cloudflare.com/ai';
const TASK = 'Text-to-Video';

const text = async (url) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response.text();
};

/** `@720p draft (per second)` is the tier `720p draft`; only per-second tiers price a clip of any length. */
const parsePrices = (page) => {
  const prices = {};
  for (const [, label, price] of page.matchAll(/<li>([^<]*?) \(per second\): \$([0-9.]+)<\/li>/g)) {
    prices[label.replace(/^@/, '').toLowerCase()] = Number(price);
  }
  return prices;
};

const index = await text(`${DOCS}/llms.txt`);
const ids = [...index.matchAll(/\(https:\/\/developers\.cloudflare\.com\/ai\/models\/([^)]+)\/index\.md\)/g)]
  .map(([, id]) => id)
  .filter((id) => !id.startsWith('@cf'));

const models = [];
for (const id of ids) {
  const page = await text(`${DOCS}/models/${id}/index.md`);
  const heading = page.match(/^# (.+)\n\n(.+?) • (.+)$/m);
  if (!heading || heading[2] !== TASK) {
    continue;
  }
  const prices = parsePrices(page);
  const schema = JSON.parse(await text(`${DOCS}/models/${id}/schema-input.json`));
  const properties = schema.properties ?? {};
  const { prompt, duration, resolution } = properties;
  // A model that needs an input with no default (a source video) cannot be driven by a prompt alone.
  const unmet = (schema.required ?? []).filter((name) => name !== 'prompt' && properties[name]?.default === undefined);
  // A model with no per-second price cannot be chosen by budget.
  if (prices.default === undefined || !prompt || unmet.length > 0) {
    continue;
  }
  models.push({
    id,
    name: heading[1],
    vendor: heading[3],
    description: page.match(/^description: (.+)$/m)?.[1] ?? '',
    prices,
    ...(duration
      ? {
          duration: {
            ...(duration.minimum !== undefined ? { min: duration.minimum } : {}),
            ...(duration.maximum !== undefined ? { max: duration.maximum } : {}),
            ...(duration.default !== undefined ? { default: duration.default } : {}),
            ...(duration.enum ? { values: duration.enum } : {}),
          },
        }
      : {}),
    resolutions: resolution?.enum ?? [],
  });
}

models.sort((left, right) => left.id.localeCompare(right.id));
const target = new URL('../src/catalog/catalog.json', import.meta.url);
await writeFile(target, `${JSON.stringify({ source: `${DOCS}/models/`, models }, null, 2)}\n`);
console.log(`${models.length} models written to ${target.pathname}`);
