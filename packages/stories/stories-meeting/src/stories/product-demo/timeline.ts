//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';

import { type Line, type Timeline } from './call.ts';
import diagram from './diagram/tracks.json';
import entities from './entities/tracks.json';
import facts from './facts/tracks.json';
import { PEOPLE, type Script, type Speaker } from './script.ts';
import speakers from './speakers/tracks.json';
import spreadsheet from './spreadsheet/tracks.json';
import summary from './summary/tracks.json';
import support from './support/tracks.json';
import tasks from './tasks/tracks.json';
import productDemo from './tracks.json';
import webSearch from './web-search/tracks.json';

/** Where storybook serves the tracks rendered on this machine; a narrow story's are in the directory of its name. */
const MEDIA = '/product-demo';

/** The directory a story's locally rendered tracks and `timeline.json` are served from. */
export const mediaPath = (name?: string): string => (name ? `${MEDIA}/${name}` : MEDIA);

/** Seconds before the first line and between lines, as `autocue/product-demo-tracks.mjs` spaces them. */
const LEAD_IN = 1.5;
const GAP = 0.45;

/** Characters a second of unhurried speech, which times a line that has no clip to measure. */
const SPEECH_RATE = 15;

/**
 * The script on a clock with no tracks behind it: each line lasts as long as it would take to say, and Kai's answer
 * waits for the work its job takes.
 */
export const silentTimeline = ({ cues, replies }: Script): Timeline => {
  let cursor = LEAD_IN;
  let asked = cursor;
  const lines: Line[] = [];
  for (const cue of cues) {
    const reply = cue.kind === 'kai' ? replies[cue.job] : undefined;
    const text = cue.kind === 'say' ? cue.text : (reply?.text ?? '');
    const start = reply ? Math.max(cursor, asked + reply.work) : cursor;
    const end = start + text.length / SPEECH_RATE;
    cursor = end + GAP;
    if (cue.kind === 'say' && /\bKai\b/.test(text)) {
      asked = end;
    }
    lines.push(
      cue.kind === 'kai'
        ? { speaker: 'kai', job: cue.job, start, end, text }
        : { speaker: cue.speaker, start, end, text },
    );
  }
  return { duration: cursor + 2, lines };
};

/** A timeline as `autocue/product-demo-tracks.mjs` writes it, before its speakers are checked. */
type Rendered = {
  duration: number;
  lines: readonly { speaker: string; job?: string; start: number; end: number; text: string }[];
  /** Where the tracks are served from, when not from the directory the timeline is in. */
  media?: string;
};

/**
 * Each story's committed manifest, by the story's name: its timeline, and where its tracks are hosted. A fresh
 * checkout plays every call from these, with nothing rendered on the machine.
 */
const MANIFESTS: Readonly<Record<string, Rendered>> = {
  '': productDemo,
  diagram,
  entities,
  facts,
  speakers,
  spreadsheet,
  summary,
  support,
  tasks,
  // The Notes variant of the Tasks story plays the same call.
  'tasks-notes': tasks,
  'web-search': webSearch,
};

const isSpeaker = (speaker: string): speaker is Speaker => speaker === 'kai' || Object.hasOwn(PEOPLE, speaker);

/**
 * The rendered timeline when it is this script's: the same lines by the same speakers, in order. Tracks rendered
 * before the script changed would put other words in the speakers' mouths.
 */
const timelineOf = ({ cues, replies }: Script, { duration, lines }: Rendered): Timeline | undefined => {
  if (lines.length !== cues.length) {
    return undefined;
  }
  const checked: Line[] = [];
  for (const [index, cue] of cues.entries()) {
    const line = lines[index];
    const expected =
      cue.kind === 'say'
        ? { speaker: cue.speaker, job: undefined, text: cue.text }
        : { speaker: 'kai', job: cue.job, text: replies[cue.job]?.text };
    if (
      !isSpeaker(line.speaker) ||
      line.speaker !== expected.speaker ||
      line.job !== expected.job ||
      line.text !== expected.text
    ) {
      return undefined;
    }
    checked.push({ ...line, speaker: line.speaker });
  }
  return { duration, lines: checked };
};

/** The timeline beside tracks rendered on this machine. Storybook answers a missing static file with its own page. */
const localTimeline = async (name?: string): Promise<Rendered | undefined> => {
  const response = await fetch(`${mediaPath(name)}/timeline.json`);
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('json')) {
    return undefined;
  }
  return response.json();
};

/** A story's timeline, and its tracks' directory when it has tracks. */
export type LoadedTimeline = { timeline: Timeline; media?: string };

/**
 * A story's timeline and where its tracks are: those rendered on this machine when they are this script's, else the
 * hosted ones its manifest names, else a silent timeline derived from the script.
 */
export const loadTimeline = async (script: Script, name?: string): Promise<LoadedTimeline> => {
  // Optional, so a local file that cannot be read or is not a timeline falls through to the manifest.
  const local = await localTimeline(name)
    .then((rendered) => {
      const timeline = rendered && timelineOf(script, rendered);
      return rendered && timeline ? { timeline, media: rendered.media ?? mediaPath(name) } : undefined;
    })
    .catch((error) => {
      log.warn('local tracks ignored', { story: name, error });
      return undefined;
    });
  if (local) {
    return local;
  }
  const manifest = MANIFESTS[name ?? ''];
  const hosted = manifest && timelineOf(script, manifest);
  if (manifest?.media && hosted) {
    return { timeline: hosted, media: manifest.media };
  }
  log.warn('no tracks match the call script, so the call plays silent', {
    render: `node packages/stories/stories-meeting/autocue/product-demo-tracks.mjs ${name ?? ''}`.trim(),
  });
  return { timeline: silentTimeline(script) };
};
