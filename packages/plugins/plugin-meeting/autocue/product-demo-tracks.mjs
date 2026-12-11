//
// Copyright 2026 DXOS.org
//

/**
 * Makes the call tracks the ProductDemo story plays: one WebM per speaker (their headshot, and their lines where the
 * call's timeline puts them), Kai's voice alone, and `timeline.json`, which the story reads to deliver each line as
 * transcription when it has been said.
 *
 *   node packages/plugins/plugin-meeting/autocue/product-demo-tracks.mjs
 *
 * The voices are macOS `say`, so it runs with no key; needs ffmpeg and Node 24 (it imports the story's script as
 * TypeScript). The tracks go to storybook's static directory and stay out of git. To use recorded voices instead,
 * replace the WebM files and keep the timeline's times.
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AVATAR_IMAGES } from '../../plugin-debug/src/samples/fieldstone/avatar-images.ts';
import { CALL, REPLIES, SPEAKERS } from '../src/stories/product-demo/script.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const OUT = path.join(ROOT, 'tools/storybook-react/static/product-demo');

const VOICES = { astrid: 'Samantha', lucia: 'Moira', kai: 'Daniel' };
const RATE = 185;

/** Seconds before the first line, and between one line and the next. */
const LEAD_IN = 1.5;
const GAP = 0.45;

/**
 * Seconds from the end of a line that asks Kai for something to Kai's answer: the process waits 5 s for the speaker to
 * go on, then each of Kai's steps before the reply takes about 2 s (six for the report, three for the follow-up).
 */
const WORK = { report: 20, followUp: 13 };

const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

const seconds = (file) =>
  Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());

const scratch = mkdtempSync(path.join(tmpdir(), 'product-demo-'));
mkdirSync(OUT, { recursive: true });

// Each line's voice clip, then its place on the call's clock.
let cursor = LEAD_IN;
let asked = cursor;
const lines = CALL.map((cue, index) => {
  const speaker = cue.kind === 'say' ? cue.speaker : 'kai';
  const text = cue.kind === 'say' ? cue.text : REPLIES[cue.job].text;
  const clip = path.join(scratch, `${index}.aiff`);
  run('say', ['-v', VOICES[speaker], '-r', String(RATE), '-o', clip, text]);
  const start = cue.kind === 'kai' ? Math.max(cursor, asked + WORK[cue.job]) : cursor;
  const end = start + seconds(clip);
  cursor = end + GAP;
  if (cue.kind === 'say' && /\bKai\b/.test(text)) {
    asked = end;
  }
  return { speaker, ...(cue.kind === 'kai' ? { job: cue.job } : {}), start, end, text, clip };
});
const duration = cursor + 2;

/** A speaker's lines as one audio stream as long as the call, silent where they do not speak. */
const voice = (speaker) => {
  const own = lines.filter((line) => line.speaker === speaker);
  const inputs = own.flatMap(({ clip }) => ['-i', clip]);
  const delayed = own.map(({ start }, index) => `[${index + 1}:a]adelay=${Math.round(start * 1000)}:all=1[a${index}]`);
  const mix = `${own.map((_, index) => `[a${index}]`).join('')}amix=inputs=${own.length}:normalize=0,apad[a]`;
  return { inputs, filter: [...delayed, mix].join(';') };
};

for (const speaker of Object.keys(SPEAKERS)) {
  const image = path.join(scratch, `${speaker}.webp`);
  const [, encoded] = AVATAR_IMAGES[SPEAKERS[speaker]].split(',');
  writeFileSync(image, Buffer.from(encoded, 'base64'));
  const { inputs, filter } = voice(speaker);
  // The headshot is square: it sits sharp in the middle of a blurred, stretched copy that fills the 16:9 tile.
  const picture =
    '[0:v]scale=1280:1280,crop=1280:720,boxblur=40,eq=brightness=-0.15[bg];[0:v]scale=720:720[fg];[bg][fg]overlay=(W-w)/2:0,fps=10[v]';
  run('ffmpeg', [
    '-y', '-loglevel', 'error', '-loop', '1', '-i', image, ...inputs,
    '-filter_complex', `${picture};${filter}`, '-map', '[v]', '-map', '[a]', '-t', String(duration),
    '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '400k', '-g', '10', '-c:a', 'libopus', '-b:a', '64k',
    path.join(OUT, `${speaker}.webm`),
  ]); // prettier-ignore
}

// Kai has no camera, so its track is its voice alone.
{
  const { inputs, filter } = voice('kai');
  run('ffmpeg', [
    '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', ...inputs,
    '-filter_complex', filter, '-map', '[a]', '-t', String(duration), '-c:a', 'libopus', '-b:a', '64k',
    path.join(OUT, 'kai.webm'),
  ]); // prettier-ignore
}

const round = (value) => Math.round(value * 100) / 100;
writeFileSync(
  path.join(OUT, 'timeline.json'),
  `${JSON.stringify(
    {
      duration: round(duration),
      lines: lines.map(({ clip, start, end, ...line }) => ({ ...line, start: round(start), end: round(end) })),
    },
    null,
    2,
  )}\n`,
);
rmSync(scratch, { recursive: true });
console.log(`wrote ${OUT}: ${round(duration)} s, ${lines.length} lines`);
