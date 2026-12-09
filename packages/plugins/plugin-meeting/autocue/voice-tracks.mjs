//
// Copyright 2026 DXOS.org
//

/**
 * Voices a conversation file and writes one call track per participant, for plugin-calls' simulated participants.
 * A participant with a `voiceId` speaks with that HeyGen voice; one with only a `voice` speaks with macOS `say`. Each
 * track is sound only, so the participant joins with the camera off, as the local user does; it is silent except
 * while they speak, and every track runs the whole conversation so they play in step.
 *
 * Writes `<id>.webm` per participant, `conversation.wav` (every voice, for laying under a recording) and
 * `timeline.json` (`lines` as `{ speaker, start, end, text }`, in seconds from the top of the tracks). Needs ffmpeg
 * with libopus, and `HEYGEN_API_KEY` (from the environment or `.secrets/heygen.env` in this checkout or the primary
 * one) when any participant has a `voiceId`.
 *
 *   node packages/plugins/plugin-meeting/autocue/voice-tracks.mjs \
 *     packages/plugins/plugin-meeting/autocue/team-sync.conversation.json temp/meeting/team-sync
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 48_000;
const HEYGEN = 'https://api.heygen.com';

const ffmpeg = (args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const duration = (file) =>
  Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]));

/** The HeyGen key from the environment, else from `.secrets/heygen.env` in this checkout or the primary one. */
const heygenKey = () => {
  if (process.env.HEYGEN_API_KEY) {
    return process.env.HEYGEN_API_KEY;
  }
  const git = (...args) =>
    execFileSync('git', args, { cwd: path.dirname(fileURLToPath(import.meta.url)) })
      .toString()
      .trim();
  const roots = [git('rev-parse', '--show-toplevel'), path.dirname(path.resolve(git('rev-parse', '--git-common-dir')))];
  const files = [...new Set(roots)].map((root) => path.join(root, '.secrets', 'heygen.env'));
  for (const file of files.filter((candidate) => existsSync(candidate))) {
    const key = readFileSync(file, 'utf8')
      .replace(/^(?:export )?HEYGEN_API_KEY=/m, '')
      .trim()
      .replace(/^"(.*)"$/, '$1');
    if (key) {
      return key;
    }
  }
  throw new Error(`no HEYGEN_API_KEY: set it in the environment or in one of ${files.join(', ')}`);
};

/** Speaks `text` with HeyGen voice `voiceId` into `file`. */
const speak = async (key, voiceId, text, file) => {
  let response;
  // HeyGen answers 503 when text-to-speech is overloaded and 429 when rate limited; both clear within seconds.
  for (let attempt = 0; attempt < 6; attempt++) {
    response = await fetch(`${HEYGEN}/v3/voices/speech`, {
      method: 'POST',
      headers: { 'X-Api-Key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice_id: voiceId, speed: 1, language: 'en' }),
    });
    if (response.status !== 429 && response.status !== 503) {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000 * 2 ** attempt));
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok || json.error) {
    throw new Error(`speech for "${text}" → ${response.status}: ${JSON.stringify(json.error ?? json).slice(0, 400)}`);
  }
  writeFileSync(file, Buffer.from(await (await fetch(json.data.audio_url)).arrayBuffer()));
};

/** Voices `conversationFile` into `out`, returning the timeline. */
export const makeTracks = async (conversationFile, out) => {
  const conversation = JSON.parse(readFileSync(conversationFile, 'utf8'));
  const { participants, leadIn, gap, tail } = conversation;
  mkdirSync(path.join(out, 'lines'), { recursive: true });

  const key = Object.values(participants).some(({ voiceId }) => voiceId) ? heygenKey() : undefined;
  let at = leadIn;
  const lines = [];
  for (const [index, { speaker, text }] of conversation.lines.entries()) {
    const { voiceId, voice } = participants[speaker];
    const name = path.join(out, 'lines', `${String(index).padStart(2, '0')}-${speaker}`);
    const file = voiceId ? `${name}.mp3` : `${name}.aiff`;
    if (voiceId) {
      await speak(key, voiceId, text, file);
    } else {
      execFileSync('say', ['-v', voice, '-o', file, text]);
    }
    const start = at;
    const end = start + duration(file);
    at = end + gap;
    lines.push({ speaker, start, end, text, file });
  }
  const total = lines.at(-1).end + tail;

  // Each speaker's lines, delayed to their place on the shared clock, over silence the length of the conversation.
  const mix = (spoken, file, codec = []) => {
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
      ...codec,
      file,
    ]);
  };

  for (const id of Object.keys(participants)) {
    mix(
      lines.filter((line) => line.speaker === id),
      path.join(out, `${id}.webm`),
      ['-c:a', 'libopus'],
    );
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
  const timeline = await makeTracks(conversationFile, out);
  console.log(`${timeline.lines.length} lines, ${timeline.total.toFixed(1)} s, written to ${out}`);
}
