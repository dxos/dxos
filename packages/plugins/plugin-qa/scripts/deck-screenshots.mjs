//
// Copyright 2026 DXOS.org
//

// Takes the screenshots of the deck (`src/stories/Deck.stories.tsx`) from the stories of a running Storybook.
//
//   node packages/plugins/plugin-qa/scripts/deck-screenshots.mjs [http://localhost:9009]

import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const [host = 'http://localhost:9009'] = process.argv.slice(2);
const root = path.join(import.meta.dirname, '../../../..');
// Playwright is a dependency of the workspace and not of this package.
const { chromium } = createRequire(path.join(root, 'package.json'))('@playwright/test');

const SHOTS = [
  { name: 'triage', story: 'components-dashboard--triage', width: 1280, height: 540 },
  { name: 'commits', story: 'components-testdetail--failing', width: 520, height: 1200, section: 'Commits' },
  { name: 'grid', story: 'components-dashboard--grid', width: 1280, height: 540 },
  { name: 'trends', story: 'components-resultstrends--stages-by-duration', width: 1500, height: 632 },
  { name: 'detail', story: 'components-testdetail--regressed', width: 640, height: 760 },
];

const browser = await chromium.launch();
await Promise.all(
  SHOTS.map(async ({ name, story, width, height, section }) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.5, colorScheme: 'dark' });
    await page.goto(`${host}/iframe.html?id=plugins-plugin-qa-${story}&viewMode=story&globals=theme:dark`);
    const target = section
      ? page.getByRole('region', { name: section })
      : page.getByText('Projects with tasks').first();
    await target.waitFor({ timeout: 60_000 });
    await page.waitForLoadState('networkidle');
    const box = section && (await target.boundingBox());
    // With the space the section has around it, since its text begins at its edge.
    const clip = box && { x: 0, y: box.y - 8, width, height: box.height + 16 };
    const png = await page.screenshot({ animations: 'disabled', ...(clip ? { clip } : {}) });
    // Playwright writes no webp, and the browser does.
    const webp = await page.evaluate(
      async (url) => {
        const image = new Image();
        image.src = url;
        await image.decode();
        const canvas = Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        canvas.getContext('2d').drawImage(image, 0, 0);
        return canvas.toDataURL('image/webp', 0.85);
      },
      `data:image/png;base64,${png.toString('base64')}`,
    );
    const file = path.join(import.meta.dirname, `../src/stories/assets/${name}.webp`);
    writeFileSync(file, Buffer.from(webp.split(',')[1], 'base64'));
    console.log(path.relative(root, file));
  }),
);
await browser.close();
