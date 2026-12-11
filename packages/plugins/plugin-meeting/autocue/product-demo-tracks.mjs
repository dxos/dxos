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
 * A story name renders that narrow story's call instead (`src/stories/product-demo/<story>/script.ts`), into its own
 * directory, `static/product-demo/<story>/`; without tracks such a story plays its call silent:
 *
 *   node packages/plugins/plugin-meeting/autocue/product-demo-tracks.mjs spreadsheet
 *
 * With `HEYGEN_API_KEY` set the voices are HeyGen's British English ones, a different one per speaker:
 *
 *   set -a; . .secrets/heygen.env; set +a
 *   node packages/plugins/plugin-meeting/autocue/product-demo-tracks.mjs
 *
 * `HEYGEN_VOICES=astrid=<id>,lucia=<id>,kai=<id>` names the voices instead of taking the first that fit
 * (`GET /v3/models/audio/voices?type=public&language=en&locale=en-GB` lists them). Each line's clip is kept in
 * `temp/product-demo/voices`, so a rerun pays only for lines whose text or voice changed. Without the key the voices
 * are macOS `say`. Needs ffmpeg and Node 24 (it imports the story's script as TypeScript). The tracks go to
 * storybook's static directory and stay out of git.
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AVATAR_IMAGES } from '../../plugin-debug/src/samples/fieldstone/avatar-images.ts';
import { SPEAKERS } from '../src/stories/product-demo/script.ts';

/** The narrow story whose call is rendered; the product demo's own when absent. */
const story = process.argv[2];
if (story && !/^[a-z0-9-]+$/.test(story)) {
  throw new Error(`not a story name: ${story}`);
}
const {
  SCRIPT: { cues: CALL, replies: REPLIES },
} = await import(`../src/stories/product-demo/${story ? `${story}/` : ''}script.ts`);

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const OUT = path.join(ROOT, 'tools/storybook-react/static/product-demo', story ?? '');

const CLIPS = path.join(ROOT, 'temp/product-demo/voices');

/** macOS voices, used when there is no HeyGen key. */
const VOICES = { astrid: 'Samantha', lucia: 'Moira', kai: 'Daniel' };
const RATE = 185;

const HEYGEN = 'https://api.heygen.com';
const GENDER = { astrid: 'female', lucia: 'female', kai: 'male' };
/** The cast: HeyGen's public British voices Prudence, Joanna and Lewis. A voice that is gone is replaced by the first that fits. */
const CAST = {
  astrid: 'f264d09b4320461b9873abbe9283b505',
  lucia: '776f9d2ff401499a8f1f2bcb4ca46004',
  kai: '80b17a1be1594e578b92c0ddf4a37fc8',
};
const key = process.env.HEYGEN_API_KEY;

const heygen = async (method, route, body) => {
  const response = await fetch(`${HEYGEN}${route}`, {
    method,
    headers: {
      'X-Api-Key': key,
      'accept': 'application/json',
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.error) {
    throw new Error(`${method} ${route}: ${response.status} ${JSON.stringify(json.error ?? json)}`);
  }
  return json;
};

/** A British English voice per speaker: the ones `HEYGEN_VOICES` names, else the first public ones that fit, no two alike. */
const castVoices = async () => {
  const named = Object.fromEntries(
    (process.env.HEYGEN_VOICES ?? '')
      .split(',')
      .filter((pair) => pair.includes('='))
      .map((pair) => pair.split('=')),
  );
  const cast = {};
  for (const speaker of Object.keys(GENDER)) {
    if (named[speaker]) {
      cast[speaker] = named[speaker];
      continue;
    }
    const { data } = await heygen(
      'GET',
      `/v3/models/audio/voices?type=public&language=en&locale=en-GB&gender=${GENDER[speaker]}&limit=50`,
    );
    const free = data.filter(({ voice_id: id, status }) => status === 'ACTIVE' && !Object.values(cast).includes(id));
    const voice = free.find(({ voice_id: id }) => id === CAST[speaker]) ?? free[0];
    if (!voice) {
      throw new Error(`no British English ${GENDER[speaker]} voice for ${speaker}`);
    }
    console.log(`${speaker}: ${voice.name} (${voice.voice_id})`);
    cast[speaker] = voice.voice_id;
  }
  return cast;
};

/**
 * Writes `text` in a HeyGen voice to an MP3, kept by voice and text so it is paid for once. The streaming endpoint
 * returns the audio itself; the other returns a link on a host that may refuse the connection.
 */
const speak = async (voiceId, text) => {
  const clip = path.join(CLIPS, `${createHash('sha256').update(`${voiceId}\n${text}`).digest('hex').slice(0, 16)}.mp3`);
  if (!existsSync(clip)) {
    const response = await fetch(`${HEYGEN}/v3/models/audio/tts/stream`, {
      method: 'POST',
      headers: { 'X-Api-Key': key, 'content-type': 'application/json' },
      body: JSON.stringify({ voice_id: voiceId, text, language: 'en', output_format: { encoding: 'mp3' } }),
    });
    const audio = Buffer.from(await response.arrayBuffer());
    if (!response.ok) {
      throw new Error(`speech for "${text.slice(0, 30)}…": ${response.status} ${audio.toString().slice(0, 300)}`);
    }
    writeFileSync(clip, audio);
  }
  return clip;
};

/** Seconds before the first line, and between one line and the next. */
const LEAD_IN = 1.5;
const GAP = 0.45;

const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

const seconds = (file) =>
  Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());

const scratch = mkdtempSync(path.join(tmpdir(), 'product-demo-'));
mkdirSync(OUT, { recursive: true });

// Each line's voice clip, then its place on the call's clock.
mkdirSync(CLIPS, { recursive: true });
const cast = key ? await castVoices() : undefined;
let cursor = LEAD_IN;
let asked = cursor;
const lines = [];
for (const [index, cue] of CALL.entries()) {
  const speaker = cue.kind === 'say' ? cue.speaker : 'kai';
  const text = cue.kind === 'say' ? cue.text : REPLIES[cue.job].text;
  let clip = path.join(scratch, `${index}.aiff`);
  if (cast) {
    clip = await speak(cast[speaker], text);
  } else {
    run('say', ['-v', VOICES[speaker], '-r', String(RATE), '-o', clip, text]);
  }
  const start = cue.kind === 'kai' ? Math.max(cursor, asked + REPLIES[cue.job].work) : cursor;
  const end = start + seconds(clip);
  cursor = end + GAP;
  if (cue.kind === 'say' && /\bKai\b/.test(text)) {
    asked = end;
  }
  lines.push({ speaker, ...(cue.kind === 'kai' ? { job: cue.job } : {}), start, end, text, clip });
}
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
