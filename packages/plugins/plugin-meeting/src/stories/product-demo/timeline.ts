//
// Copyright 2026 DXOS.org
//

import { type Line, type Timeline } from './call.ts';
import { type Script } from './script.ts';

/** Where storybook serves every story's tracks from; a narrow story's are in the directory of its name. */
const MEDIA = '/product-demo';

/** The directory a story's tracks and `timeline.json` are served from. */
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

/** A story's timeline, and its tracks' directory when it has tracks. */
export type LoadedTimeline = { timeline: Timeline; media?: string };

/**
 * The timeline rendered beside a story's tracks, else a silent one derived from its script. Storybook answers a
 * missing static file with its own page, so only a JSON response counts as a timeline.
 */
export const loadTimeline = async (script: Script, name?: string): Promise<LoadedTimeline> => {
  const media = mediaPath(name);
  const response = await fetch(`${media}/timeline.json`);
  if (response.ok && (response.headers.get('content-type') ?? '').includes('json')) {
    const timeline: Timeline = await response.json();
    return { timeline, media: timeline.media ?? media };
  }
  return { timeline: silentTimeline(script) };
};
