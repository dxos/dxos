//
// Copyright 2026 DXOS.org
//

/**
 * A virtual X screen for `--capture x11`: Chromium runs headed on it and ffmpeg grabs the page's rectangle at a steady
 * frame rate. Chromium's screencast is paced by its own JPEG encode and acknowledgements, so it delivers a fraction of
 * the display rate (about 8 fps at 2x on a 4-core sandbox); a grab of the screen keeps every frame the compositor
 * presents.
 */

import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const FFMPEG = process.env.FFMPEG_PATH ?? 'ffmpeg';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** CSS pixels kept above the page for the browser's own tab strip and toolbar, which the grab leaves out. */
export const CHROME_ALLOWANCE = 200;

/** A free X display number: the lock file Xvfb writes is the only reliable sign one is taken. */
export const freeDisplay = () => {
  for (let number = 99; number < 200; number++) {
    if (!existsSync(`/tmp/.X${number}-lock`)) {
      return `:${number}`;
    }
  }
  throw new Error('no free X display between :99 and :199');
};

/** Whether Xvfb is on the path and ffmpeg has x11grab and libx264, which the grab encodes with. */
export const canGrabX11 = () =>
  spawnSync('which', ['Xvfb']).status === 0 &&
  (spawnSync(FFMPEG, ['-hide_banner', '-devices'], { encoding: 'utf8' }).stdout ?? '').includes('x11grab') &&
  (spawnSync(FFMPEG, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout ?? '').includes('libx264');

/**
 * Starts Xvfb with a screen of `size` device pixels.
 *
 * @param {{ width: number, height: number }} size
 */
export const startScreen = async (size) => {
  const display = freeDisplay();
  const server = spawn('Xvfb', [display, '-screen', '0', `${size.width}x${size.height}x24`, '-nolisten', 'tcp'], {
    stdio: 'ignore',
  });
  const lock = `/tmp/.X${display.slice(1)}-lock`;
  for (let attempt = 0; attempt < 50 && !existsSync(lock); attempt++) {
    await sleep(100);
  }
  if (!existsSync(lock)) {
    server.kill();
    throw new Error(`Xvfb did not start on ${display}`);
  }
  return { display, close: () => void server.kill() };
};

/**
 * Where the page's top-left corner sits on the screen, in device pixels: the window's chrome above it has no fixed
 * height, so a full-page marker is painted and found in one grabbed frame.
 *
 * @param {import('@playwright/test').Page} page
 * @param {{ display: string, screen: { width: number, height: number } }} options
 */
export const locatePage = async (page, { display, screen }) => {
  const MARKER = 'rgb(255, 0, 255)';
  await page.evaluate((color) => {
    const marker = document.createElement('div');
    marker.id = '__demo_x11_marker__';
    marker.style.cssText = `position:fixed;inset:0;z-index:2147483647;background:${color}`;
    document.documentElement.append(marker);
  }, MARKER);
  try {
    await sleep(500);
    const grab = spawnSync(
      FFMPEG,
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-f',
        'x11grab',
        '-video_size',
        `${screen.width}x${screen.height}`,
        '-i',
        `${display}+0,0`,
        '-frames:v',
        '1',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-',
      ],
      { maxBuffer: screen.width * screen.height * 3 + 1024 },
    );
    const pixels = grab.stdout;
    if (grab.status !== 0 || !pixels || pixels.length < screen.width * screen.height * 3) {
      throw new Error(`could not grab ${display}: ${grab.stderr?.toString().trim()}`);
    }
    for (let index = 0; index < screen.width * screen.height; index++) {
      const [red, green, blue] = [pixels[index * 3], pixels[index * 3 + 1], pixels[index * 3 + 2]];
      if (red > 240 && green < 16 && blue > 240) {
        return { x: index % screen.width, y: Math.floor(index / screen.width) };
      }
    }
    throw new Error(`the page is not on ${display}`);
  } finally {
    await page.evaluate(() => document.getElementById('__demo_x11_marker__')?.remove());
  }
};
