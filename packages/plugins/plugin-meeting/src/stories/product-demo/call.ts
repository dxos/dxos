//
// Copyright 2026 DXOS.org
//

import { type Feed } from '@dxos/echo';
import { type Space } from '@dxos/react-client/echo';

import { type Meeting } from '#types';

import { type Job, type Speaker } from './script.ts';

/** Where storybook serves the call's tracks and their timeline from. */
export const MEDIA = '/product-demo';

/** One line of the call on the tracks' clock, in seconds from the moment the speakers start. */
export type Line = { speaker: Speaker; job?: Job; start: number; end: number; text: string };

/** What `autocue/product-demo-tracks.mjs` writes beside the tracks. */
export type Timeline = { duration: number; lines: Line[] };

/** The seeded space and the meeting the call is for. */
export type Scene = { space: Space; meeting: Meeting.Meeting; feed: Feed.Feed; timeline: Timeline };

/**
 * The call behind the demo: who is in it, how their speech becomes the transcription the meeting's participant process
 * reads, and where that process is started. The story drives it and knows nothing else about the call, so the same
 * scene, script and agent run over a simulated call or a real one.
 */
export interface DemoCall {
  /** Once the space is seeded and before Play: everything that can be made ready without starting the conversation. */
  prepare(scene: Scene): Promise<void>;
  /** On Play: joins the call and starts every speaker's track; resolves as the timeline's clock starts. */
  start(scene: Scene): Promise<void>;
  /** A scripted line has just been said; a call with no transcription of its own delivers the line here. */
  said(line: Line): void;
  /** Leaves the call and releases what {@link prepare} and {@link start} made. */
  close(): Promise<void>;
}
