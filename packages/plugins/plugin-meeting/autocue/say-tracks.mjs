//
// Copyright 2026 DXOS.org
//

/**
 * Voices a conversation file with macOS `say` and writes one call track per participant, for plugin-calls' simulated
 * participants: each track is the person's sample-space portrait over a waveform of their own voice, silent except
 * while they speak, and every track runs the whole conversation so they play in step.
 *
 * Writes `<id>.webm` per participant, `conversation.wav` (every voice, for laying under a recording) and
 * `timeline.json` (`lines` as `{ speaker, start, end, text }`, in seconds from the top of the tracks). Needs macOS and
 * ffmpeg with libvpx-vp9 and libopus.
 *
 *   node packages/plugins/plugin-meeting/autocue/say-tracks.mjs \
 *     packages/plugins/plugin-meeting/autocue/team-sync.conversation.json temp/meeting/team-sync
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AVATARS = fileURLToPath(new URL('../../plugin-debug/src/samples/fieldstone/avatars/', import.meta.url));
const RATE = 48_000;
const FPS = 25;
const SIZE = { width: 640, height: 360 };
const PORTRAIT = 180;
const BACKGROUND = '0x1b1e24';
const WAVE = '0x7dd3fc';

const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const duration = (file) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));

/** Voices `conversationFile` into `out`, returning the timeline. */
export const makeTracks = (conversationFile, out) => {
  const conversation = JSON.parse(readFileSync(conversationFile, 'utf8'));
  const { participants, leadIn, gap, tail } = conversation;
  mkdirSync(path.join(out, 'lines'), { recursive: true });

  let at = leadIn;
  const lines = conversation.lines.map(({ speaker, text }, index) => {
    const file = path.join(out, 'lines', `${String(index).padStart(2, '0')}-${speaker}.aiff`);
    execFileSync('say', ['-v', participants[speaker].voice, '-o', file, text]);
    const start = at;
    const end = start + duration(file);
    at = end + gap;
    return { speaker, start, end, text, file };
  });
  const total = lines.at(-1).end + tail;

  // Each speaker's lines, delayed to their place on the shared clock, over silence the length of the conversation.
  const mix = (spoken, file) => {
    const inputs = spoken.flatMap((line) => ['-i', line.file]);
    const delays = spoken
      .map(
        (line, index) => `[${index + 1}:a]aresample=${RATE},adelay=${Math.round(line.start * 1000)}:all=1[l${index}]`,
      )
      .join(';');
    const labels = spoken.map((_, index) => `[l${index}]`).join('');
    ffmpeg([
      '-f',
      'lavfi',
      '-t',
      String(total),
      '-i',
      `anullsrc=r=${RATE}:cl=mono`,
      ...inputs,
      '-filter_complex',
      `${delays};[0:a]${labels}amix=inputs=${spoken.length + 1}:normalize=0:duration=first[a]`,
      '-map',
      '[a]',
      '-ac',
      '1',
      file,
    ]);
  };

  for (const [id, { portrait }] of Object.entries(participants)) {
    const voice = path.join(out, `${id}.wav`);
    mix(
      lines.filter((line) => line.speaker === id),
      voice,
    );
    const radius = PORTRAIT / 2;
    ffmpeg([
      '-loop',
      '1',
      '-framerate',
      String(FPS),
      '-i',
      path.join(AVATARS, portrait),
      '-i',
      voice,
      '-filter_complex',
      [
        `color=c=${BACKGROUND}:s=${SIZE.width}x${SIZE.height}:r=${FPS}[bg]`,
        `[0:v]scale=${PORTRAIT}:${PORTRAIT},format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='if(lte(hypot(X-${radius},Y-${radius}),${radius}),255,0)'[face]`,
        `[1:a]asplit[sound][shown]`,
        `[shown]volume=4,showwaves=s=${SIZE.width - 200}x80:mode=cline:draw=full:scale=sqrt:rate=${FPS}:colors=${WAVE}[wave]`,
        `[bg][face]overlay=(W-w)/2:60[top]`,
        `[top][wave]overlay=(W-w)/2:${SIZE.height - 100}:shortest=1[v]`,
      ].join(';'),
      '-map',
      '[v]',
      '-map',
      '[sound]',
      '-t',
      String(total),
      '-c:v',
      'libvpx-vp9',
      '-b:v',
      '0',
      '-crf',
      '30',
      '-row-mt',
      '1',
      '-deadline',
      'realtime',
      '-c:a',
      'libopus',
      path.join(out, `${id}.webm`),
    ]);
  }

  mix(lines, path.join(out, 'conversation.wav'));
  const timeline = {
    total,
    lines: lines.map(({ speaker, start, end, text }) => ({ speaker, start, end, text })),
  };
  writeFileSync(path.join(out, 'timeline.json'), JSON.stringify(timeline, null, 2));
  return timeline;
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [conversationFile, out] = process.argv.slice(2);
  const timeline = makeTracks(conversationFile, out);
  console.log(`${timeline.lines.length} lines, ${timeline.total.toFixed(1)} s, written to ${out}`);
}
