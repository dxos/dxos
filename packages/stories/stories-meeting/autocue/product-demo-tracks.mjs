//
// Copyright 2026 DXOS.org
//

/**
 * Makes the call tracks the product demo stories play: one WebM per speaker (their headshot, and their lines where
 * the call's timeline puts them), Kai's voice alone, and the timeline the story reads to deliver each line as
 * transcription when it has been said.
 *
 *   set -a; . .secrets/heygen.env; set +a
 *   node packages/stories/stories-meeting/autocue/product-demo-tracks.mjs            # the product demo
 *   node packages/stories/stories-meeting/autocue/product-demo-tracks.mjs spreadsheet # one narrow story
 *   node packages/stories/stories-meeting/autocue/product-demo-tracks.mjs all         # every story
 *
 * A story's name is its directory under `src/stories/product-demo/`, which holds its `script.ts`.
 *
 * The tracks are cached in the `agent-artifacts` R2 bucket by content. A story's hash covers everything that decides
 * its tracks (the speakers, their headshots and voices, every line, Kai's replies and waits, the spacing, the style
 * and `VERSION`), and its tracks live under `autocue/product-demo-tracks/<hash>/`, which dx.pub serves with the CORS
 * header a `<video crossOrigin>` needs (the bucket's r2.dev host sends none). A story whose hash is already there is
 * not rendered again. Either way the script writes the story's manifest, `src/stories/product-demo/[<story>/]tracks.json`
 * (the timeline and where the tracks are), which is committed: a checkout plays every story with no key and no
 * local file. Uploading needs `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` (`.secrets/r2.env`; see the
 * hosting-artifacts skill).
 *
 * A render also leaves the tracks in storybook's static directory (`tools/storybook-react/static/product-demo/`,
 * not in git), and the story prefers those to the hosted ones when they match its script. `--local` renders there
 * and neither uploads nor writes a manifest.
 *
 * Voices are HeyGen's public British English ones, named in `CAST`; `HEYGEN_VOICES=astrid=<id>,kofi=<id>,kai=<id>`
 * names others (`GET /v3/models/audio/voices?type=public&language=en&locale=en-GB` lists them). Each line's clip is
 * kept in `temp/product-demo/voices`, so a rerun pays only for lines whose text or voice changed. Without
 * `HEYGEN_API_KEY` the voices are macOS `say`, and the render is local only.
 *
 * Style: by default (`--talking`) each speaker's headshot is lip-synced to their lines with HeyGen's Avatar 6
 * (`POST /v3/models/avatars`, driven by the line's own voice clip, about $0.05 a second of speech), and a clip of
 * the speaker listening loops through the stretches where they are silent. Each face clip is kept in
 * `temp/product-demo/faces`, so a line is paid for once, and the run stops before the wallet would fall under $2.
 * `--still` holds the headshot still instead and spends nothing on video; it is also what a run with no
 * `HEYGEN_API_KEY` makes. The two styles hash apart, so both can be cached; the manifest names the last one made.
 *
 * Needs ffmpeg and Node 24 (it imports the stories' scripts as TypeScript).
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolveCname } from 'node:dns/promises';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { AVATAR_IMAGES } from '../../../plugins/plugin-debug/src/samples/fieldstone/avatar-images.ts';
import { PEOPLE, speakersOf } from '../src/stories/product-demo/script.ts';

/** Bumped when the way a track is made changes, so every story renders again. */
const VERSION = 1;

/** Every story with a call; the product demo's own is the empty name. */
const STORIES = [
  '',
  'spreadsheet',
  'diagram',
  'web-search',
  'entities',
  'facts',
  'speakers',
  'summary',
  'tasks',
  'support',
];

const flags = process.argv.slice(2).filter((argument) => argument.startsWith('--'));
const names = process.argv.slice(2).filter((argument) => !argument.startsWith('--'));
const unknown = flags.filter((flag) => !['--still', '--talking', '--local'].includes(flag));
if (unknown.length > 0 || names.some((name) => name !== 'all' && !/^[a-z0-9-]+$/.test(name))) {
  throw new Error(`usage: product-demo-tracks.mjs [<story>... | all] [--still | --talking] [--local]`);
}
const stories = names.includes('all') ? STORIES : names.length > 0 ? names : [''];
const LOCAL = flags.includes('--local');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const STORY_DIR = path.join(ROOT, 'packages/stories/stories-meeting/src/stories/product-demo');
const STATIC = path.join(ROOT, 'tools/storybook-react/static/product-demo');
const CLIPS = path.join(ROOT, 'temp/product-demo/voices');
const FACES = path.join(ROOT, 'temp/product-demo/faces');

/** The bucket prefix dx.pub serves as `/demo/`; a hash's directory holds tracks and a timeline, never a page. */
const PREFIX = 'product-demo-tracks';
const HOSTED = `https://dx.pub/demo/${PREFIX}`;
const UPLOAD = path.join(ROOT, '.agents/skills/hosting-artifacts/scripts/upload-artifact.mjs');
/** A browser origin, sent to check that the host answers a cross-origin `<video>`. */
const ORIGIN = 'http://localhost:9009';

/** macOS voices, used when there is no HeyGen key. */
const SAY = { astrid: 'Samantha', kofi: 'Daniel', lucia: 'Moira', omar: 'Rishi', kai: 'Fred' };
const RATE = 185;

const HEYGEN = 'https://api.heygen.com';
/** The cast: HeyGen's public British voices Prudence, Roderic (old, deep, rich), Joanna, Callan and Lewis. */
const CAST = {
  astrid: 'f264d09b4320461b9873abbe9283b505',
  kofi: 'b5c5b28db1ea408abc7d851202983bdb',
  lucia: '776f9d2ff401499a8f1f2bcb4ca46004',
  omar: 'bd24de5f981543f1a03dfbee6d4db375',
  kai: '80b17a1be1594e578b92c0ddf4a37fc8',
};
const key = process.env.HEYGEN_API_KEY;
const STYLE = flags.includes('--still') || !key ? 'still' : 'talking';
const voices = key
  ? {
      ...CAST,
      ...Object.fromEntries(
        (process.env.HEYGEN_VOICES ?? '')
          .split(',')
          .filter((pair) => pair.includes('='))
          .map((pair) => pair.split('=')),
      ),
    }
  : SAY;

/** The model that animates a headshot, and how it is told to hold the speaker. */
const AVATAR_MODEL = 'heygen-avatar-6-turbo';
/** What the model costs for a second of audio, and the balance a run leaves in the wallet, in dollars. */
const AVATAR_RATE = 0.05;
const WALLET_FLOOR = 2;
/** Face clips rendered at once. */
const PARALLEL = 3;
const MOTION = {
  speaking:
    'A person on a video call, head and shoulders, facing the camera and speaking calmly. Small natural head movements and blinks, no hand gestures, the camera does not move.',
  listening:
    'A person on a video call, head and shoulders, facing the camera and listening with the mouth closed. Slow blinks and a slight nod, no speech, no hand gestures, the camera does not move.',
};
/** Seconds of the listening clip that is looped while a speaker is silent. */
const IDLE = 4;

/** Seconds before the first line, and between one line and the next. */
const LEAD_IN = 1.5;
const GAP = 0.45;

const run = (command, args) => execFileSync(command, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

const seconds = (file) =>
  Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());

const digest = (value) => createHash('sha256').update(value).digest('hex');

const round = (value) => Math.round(value * 100) / 100;

/**
 * Writes `text` in a HeyGen voice to an MP3, kept by voice and text so it is paid for once. The streaming endpoint
 * returns the audio itself; the other returns a link on a host that may refuse the connection.
 */
const speak = async (voiceId, text) => {
  const clip = path.join(CLIPS, `${digest(`${voiceId}\n${text}`).slice(0, 16)}.mp3`);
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
    rendered.voices++;
  }
  return clip;
};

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
  return json.data;
};

/**
 * A finished video's bytes. HeyGen serves them from a host some networks reset connections to, so a refused download
 * is asked of the same CDN distribution under its own name.
 */
const download = async (url) => {
  const direct = await fetch(url).catch(() => undefined);
  if (direct) {
    if (!direct.ok) {
      throw new Error(`download answered ${direct.status}`);
    }
    return Buffer.from(await direct.arrayBuffer());
  }
  const { host, pathname, search } = new URL(url);
  const [alias] = await resolveCname(host);
  return new Promise((resolve, reject) => {
    https
      .get({ host: alias, servername: alias, path: `${pathname}${search}`, headers: { host } }, (response) => {
        const chunks = [];
        response.on('data', (chunk) => chunks.push(chunk));
        response.on('end', () =>
          response.statusCode === 200
            ? resolve(Buffer.concat(chunks))
            : reject(new Error(`download through ${alias} answered ${response.statusCode}`)),
        );
      })
      .on('error', reject);
  });
};

/** Stops before a render that would take the wallet under the floor. */
const afford = async (cost) => {
  const { wallet } = await heygen('GET', '/v3/users/me');
  if (wallet && wallet.remaining_balance - cost < WALLET_FLOOR) {
    throw new Error(
      `the wallet holds ${wallet.remaining_balance}; a ${cost.toFixed(2)} render would leave under ${WALLET_FLOOR}`,
    );
  }
};

/**
 * The speaker's headshot performing `audio`, as an MP4 kept by headshot, audio and direction so it is paid for once;
 * the render's id is kept beside it from the moment it is paid for, so an interrupted run collects it instead of
 * paying again. The model sizes its picture from the reference, so the 240 px headshot is enlarged first.
 */
const animate = async (speaker, audio, motion) => {
  const sound = readFileSync(audio);
  const base = path.join(
    FACES,
    digest(`${AVATAR_MODEL}\n${AVATAR_IMAGES[PEOPLE[speaker]]}\n${digest(sound)}\n${motion}`).slice(0, 16),
  );
  const clip = `${base}.mp4`;
  if (existsSync(clip)) {
    return clip;
  }
  if (!existsSync(`${base}.id`)) {
    await afford(seconds(audio) * AVATAR_RATE);
    const scratch = mkdtempSync(path.join(tmpdir(), 'product-demo-face-'));
    try {
      const small = path.join(scratch, 'face.webp');
      const large = path.join(scratch, 'face.png');
      writeFileSync(small, Buffer.from(AVATAR_IMAGES[PEOPLE[speaker]].split(',')[1], 'base64'));
      run('ffmpeg', ['-y', '-loglevel', 'error', '-i', small, '-vf', 'scale=720:720:flags=lanczos', large]);
      const { video_id: id } = await heygen('POST', '/v3/models/avatars', {
        model: AVATAR_MODEL,
        reference_images: [{ type: 'base64', media_type: 'image/png', data: readFileSync(large).toString('base64') }],
        audio: {
          type: 'base64',
          media_type: audio.endsWith('.wav') ? 'audio/wav' : 'audio/mpeg',
          data: sound.toString('base64'),
        },
        output_width: 720,
        output_height: 720,
        motion_prompt: motion,
      });
      writeFileSync(`${base}.id`, id);
      rendered.faces++;
    } finally {
      rmSync(scratch, { recursive: true });
    }
  }
  const id = readFileSync(`${base}.id`, 'utf8').trim();
  for (;;) {
    const video = await heygen('GET', `/v3/models/videos/${id}`);
    if (video.status === 'completed') {
      writeFileSync(clip, await download(video.video_url));
      return clip;
    }
    if (video.status === 'failed' || video.status === 'cancelled') {
      rmSync(`${base}.id`);
      throw new Error(`video ${id}: ${video.failure_code} ${video.failure_message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
};

/** What was paid for in this run. */
const rendered = { voices: 0, faces: 0 };

const loadScript = async (story) => {
  const {
    SCRIPT: { cues, replies, speakers },
  } = await import(`../src/stories/product-demo/${story ? `${story}/` : ''}script.ts`);
  return { cues, replies, speakers };
};

/** Everything that decides a story's tracks; two stories with the same call share them. */
const hashOf = ({ cues, replies, speakers }) =>
  digest(
    JSON.stringify({
      version: VERSION,
      style: STYLE === 'talking' ? { model: AVATAR_MODEL, motion: MOTION, idle: IDLE } : 'still',
      leadIn: LEAD_IN,
      gap: GAP,
      speakers: speakersOf({ speakers }).map(([id, name]) => [id, name, digest(AVATAR_IMAGES[name]), voices[id]]),
      kai: voices.kai,
      cues,
      replies: Object.fromEntries(Object.entries(replies).map(([job, { text, work }]) => [job, { text, work }])),
    }),
  ).slice(0, 20);

/** The hosted timeline of a hash, when its tracks have been uploaded. */
const hosted = async (hash) => {
  const response = await fetch(`${HOSTED}/${hash}/timeline.json`);
  return response.ok && (response.headers.get('content-type') ?? '').includes('json') ? response.json() : undefined;
};

/** Each line's voice clip, then its place on the call's clock. */
const place = async ({ cues, replies }, scratch) => {
  let cursor = LEAD_IN;
  let asked = cursor;
  const lines = [];
  for (const [index, cue] of cues.entries()) {
    const speaker = cue.kind === 'say' ? cue.speaker : 'kai';
    const text = cue.kind === 'say' ? cue.text : replies[cue.job].text;
    let clip = path.join(scratch, `${index}.aiff`);
    if (key) {
      clip = await speak(voices[speaker], text);
    } else {
      run('say', ['-v', voices[speaker], '-r', String(RATE), '-o', clip, text]);
    }
    const start = cue.kind === 'kai' ? Math.max(cursor, asked + replies[cue.job].work) : cursor;
    const end = start + seconds(clip);
    cursor = end + GAP;
    if (cue.kind === 'say' && /\bKai\b/.test(text)) {
      asked = end;
    }
    lines.push({ speaker, ...(cue.kind === 'kai' ? { job: cue.job } : {}), start, end, text, clip });
  }
  return { lines, duration: cursor + 2 };
};

/** A speaker's lines as one audio stream as long as the call, silent where they do not speak. */
const voice = (own, first) => {
  const inputs = own.flatMap(({ clip }) => ['-i', clip]);
  const delayed = own.map(
    ({ start }, index) => `[${first + index}:a]adelay=${Math.round(start * 1000)}:all=1[a${index}]`,
  );
  const mix = `${own.map((_, index) => `[a${index}]`).join('')}amix=inputs=${own.length}:normalize=0,apad[a]`;
  return { inputs, filter: [...delayed, mix].join(';') };
};

/** The square picture sits sharp in the middle of a blurred, stretched copy that fills the 16:9 tile. */
const tile = (source, fps) =>
  `${source}split[back][front];[back]scale=1280:1280,crop=1280:720,boxblur=40,eq=brightness=-0.15[bg];[front]scale=720:720[fg];[bg][fg]overlay=(W-w)/2:0,fps=${fps}[v]`;

/** A speaker's track with their headshot held still. */
const still = (speaker, own, duration, scratch, out) => {
  const image = path.join(scratch, `${speaker}.webp`);
  writeFileSync(image, Buffer.from(AVATAR_IMAGES[PEOPLE[speaker]].split(',')[1], 'base64'));
  const { inputs, filter } = voice(own, 1);
  run('ffmpeg', [
    '-y', '-loglevel', 'error', '-loop', '1', '-i', image, ...inputs,
    '-filter_complex', `${tile('[0:v]', 10)};${filter}`, '-map', '[v]', '-map', '[a]', '-t', String(duration),
    '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '400k', '-g', '10', '-c:a', 'libopus', '-b:a', '64k',
    out,
  ]); // prettier-ignore
};

/** The audio a speaker listens to: silence, as long as the listening clip. */
const quiet = (scratch) => {
  const silence = path.join(scratch, 'silence.wav');
  if (!existsSync(silence)) {
    run('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(IDLE), silence]); // prettier-ignore
  }
  return silence;
};

/** Renders every face clip a call needs, a few at a time: each takes about a minute, and composing then finds them made. */
const animateAll = async (script, lines, scratch) => {
  const wanted = [
    ...speakersOf(script).map(([speaker]) => [speaker, quiet(scratch), MOTION.listening]),
    ...lines.filter(({ speaker }) => speaker !== 'kai').map(({ speaker, clip }) => [speaker, clip, MOTION.speaking]),
  ];
  const workers = Array.from({ length: PARALLEL }, async () => {
    for (let next = wanted.shift(); next; next = wanted.shift()) {
      await animate(...next);
    }
  });
  await Promise.all(workers);
};

/**
 * A speaker's track with their face lip-synced to each line: the listening clip loops for the whole call, and each
 * line's clip covers it while the line is said.
 */
const talking = async (speaker, own, duration, scratch, out) => {
  const silence = quiet(scratch);
  // Played forward then backward, so the loop has no jump where it starts over.
  const idle = path.join(scratch, `${speaker}-idle.mp4`);
  run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', await animate(speaker, silence, MOTION.listening),
    '-filter_complex', '[0:v]fps=25,split[forward][copy];[copy]reverse[backward];[forward][backward]concat=n=2:v=1[v]',
    '-map', '[v]', '-c:v', 'libx264', '-crf', '16', idle,
  ]); // prettier-ignore
  const faces = [];
  for (const line of own) {
    faces.push(await animate(speaker, line.clip, MOTION.speaking));
  }
  const { inputs, filter } = voice(own, 1 + faces.length);
  const covered = own.map(
    ({ start, end }, index) =>
      `[${index + 1}:v]scale=720:720,setpts=PTS-STARTPTS+${start}/TB[f${index}];` +
      `[s${index}][f${index}]overlay=enable='between(t,${start},${end})':eof_action=pass[s${index + 1}]`,
  );
  run('ffmpeg', [
    '-y', '-loglevel', 'error', '-stream_loop', '-1', '-i', idle, ...faces.flatMap((face) => ['-i', face]), ...inputs,
    '-filter_complex', [`[0:v]scale=720:720,fps=25[s0]`, ...covered, tile(`[s${own.length}]`, 25), filter].join(';'),
    '-map', '[v]', '-map', '[a]', '-t', String(duration),
    '-c:v', 'libvpx', '-deadline', 'good', '-cpu-used', '4', '-b:v', '900k', '-g', '50', '-c:a', 'libopus', '-b:a', '64k',
    out,
  ]); // prettier-ignore
};

/** Renders a story's tracks and timeline into storybook's static directory. */
const render = async (story, script, hash) => {
  const out = path.join(STATIC, story);
  const scratch = mkdtempSync(path.join(tmpdir(), 'product-demo-'));
  mkdirSync(out, { recursive: true });
  mkdirSync(CLIPS, { recursive: true });
  mkdirSync(FACES, { recursive: true });
  try {
    const { lines, duration } = await place(script, scratch);
    if (STYLE === 'talking') {
      await animateAll(script, lines, scratch);
    }
    const tracks = {};
    for (const [speaker] of speakersOf(script)) {
      const own = lines.filter((line) => line.speaker === speaker);
      const file = path.join(out, `${speaker}.webm`);
      await (STYLE === 'talking' ? talking : still)(speaker, own, duration, scratch, file);
      tracks[speaker] = statSync(file).size;
    }
    // Kai has no camera, so its track is its voice alone.
    {
      const { inputs, filter } = voice(lines.filter((line) => line.speaker === 'kai'), 1); // prettier-ignore
      const file = path.join(out, 'kai.webm');
      run('ffmpeg', [
        '-y', '-loglevel', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', ...inputs,
        '-filter_complex', inputs.length > 0 ? filter : '[0:a]anull[a]', '-map', '[a]', '-t', String(duration), '-c:a', 'libopus', '-b:a', '64k',
        file,
      ]); // prettier-ignore
      tracks.kai = statSync(file).size;
    }
    const timeline = {
      hash,
      style: STYLE,
      duration: round(duration),
      tracks,
      lines: lines.map(({ clip, start, end, ...line }) => ({ ...line, start: round(start), end: round(end) })),
    };
    writeFileSync(path.join(out, 'timeline.json'), `${JSON.stringify(timeline, null, 2)}\n`);
    return timeline;
  } finally {
    rmSync(scratch, { recursive: true });
  }
};

/** Puts a rendered story under its hash; the timeline goes last, since its presence says the tracks are there. */
const upload = (story, timeline) => {
  for (const file of [...Object.keys(timeline.tracks).map((speaker) => `${speaker}.webm`), 'timeline.json']) {
    run('node', [
      UPLOAD,
      path.join(STATIC, story, file),
      '--key',
      `autocue/${PREFIX}/${timeline.hash}/${file}`,
      '--cache-control',
      'public, max-age=31536000, immutable',
    ]);
  }
};

/** Fails unless every track answers a cross-origin request with the bytes the timeline counts. */
const verify = async (timeline) => {
  for (const [speaker, bytes] of Object.entries(timeline.tracks)) {
    const url = `${HOSTED}/${timeline.hash}/${speaker}.webm`;
    const response = await fetch(url, { method: 'HEAD', headers: { origin: ORIGIN } });
    const served = Number(response.headers.get('content-length'));
    if (!response.ok || served !== bytes || !response.headers.get('access-control-allow-origin')) {
      throw new Error(`${url}: ${response.status}, ${served} of ${bytes} bytes, or no CORS header`);
    }
  }
};

for (const story of stories) {
  const label = story || 'product demo';
  const script = await loadScript(story);
  const hash = hashOf(script);
  if (LOCAL || !key) {
    const { duration, lines } = await render(story, script, hash);
    console.log(`${label}: rendered locally, ${duration} s, ${lines.length} lines`);
    continue;
  }
  let timeline = await hosted(hash);
  if (timeline) {
    console.log(`${label}: ${hash} is cached`);
  } else {
    timeline = await render(story, script, hash);
    upload(story, timeline);
    console.log(`${label}: ${hash} rendered and uploaded, ${timeline.duration} s, ${timeline.lines.length} lines`);
  }
  await verify(timeline);
  const { tracks, ...rest } = timeline;
  writeFileSync(
    path.join(STORY_DIR, story, 'tracks.json'),
    `${JSON.stringify({ ...rest, media: `${HOSTED}/${hash}`, tracks }, null, 2)}\n`,
  );
}
console.log(`paid for ${rendered.voices} voice clips and ${rendered.faces} face clips`);
