#!/usr/bin/env bun
//
// Copyright 2026 DXOS.org
//

/**
 * Takes the screenshots of the deck (`src/stories/Deck.stories.tsx`) from the stories of a running Storybook.
 *
 * Usage: `bun packages/plugins/plugin-qa/scripts/deck-screenshots.ts [http://localhost:9009]`
 */

import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

type Shot = {
  name: string;
  story: string;
  width: number;
  height: number;
  /** Seen once the view has its data. */
  text?: string;
  /** The section of the detail to cut out, instead of the whole page. */
  section?: string;
};

const [host = 'http://localhost:9009'] = process.argv.slice(2);
const root = path.join(import.meta.dirname, '../../../..');

/** A cold Storybook compiles a story on its first visit. */
const TIMEOUT = 60 * 1_000;

const SHOTS: readonly Shot[] = [
  { name: 'overview', story: 'components-dashboard--overview', width: 1280, height: 780, text: 'Projects with tasks' },
  { name: 'commits', story: 'components-testdetail--failing', width: 520, height: 1200, section: 'Commits' },
  { name: 'tests', story: 'components-dashboard--tests', width: 1280, height: 640, text: 'Projects with tasks' },
  {
    name: 'charts',
    story: 'components-results--charts-of-stages',
    width: 1500,
    height: 720,
    text: 'Projects with tasks',
  },
  {
    name: 'flows',
    story: 'components-results--flow-with-demo',
    width: 1280,
    height: 640,
    text: 'Work through a test plan',
  },
  { name: 'detail', story: 'components-testdetail--regressed', width: 640, height: 760, text: 'Projects with tasks' },
];

const browser = await chromium.launch();
await Promise.all(
  SHOTS.map(async ({ name, story, width, height, text = '', section }) => {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1.5, colorScheme: 'dark' });
    await page.goto(`${host}/iframe.html?id=plugins-plugin-qa-${story}&viewMode=story&globals=theme:dark`);
    const target = section ? page.getByRole('region', { name: section }) : page.getByText(text).first();
    await target.waitFor({ timeout: TIMEOUT });
    await page.waitForLoadState('networkidle');
    const box = section ? await target.boundingBox() : undefined;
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
        canvas.getContext('2d')?.drawImage(image, 0, 0);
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
