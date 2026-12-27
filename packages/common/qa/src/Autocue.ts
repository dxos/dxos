//
// Copyright 2026 DXOS.org
//

import { type TestResult } from './report.ts';

/**
 * The autocue bundle manifest (`autocue@1`), specified in `.agents/skills/autocue/FORMAT.md`. The performance harness
 * writes one for every flow it measures, and `.agents/skills/autocue/scripts/pack.mjs` one for recorded demos. Paths are relative to the bundle root unless they are absolute URLs.
 */
export type Manifest = {
  format: 'autocue@1';
  title: string;
  created?: string;
  /** Where the bundle is hosted, when it was uploaded; links that must leave an Artifact use it. */
  hosted?: string;
  /** The whole bundle as one archive. */
  archive?: string;
  demos: Demo[];
};

export type Demo = {
  /** The page's `#hash` for this demo. */
  id: string;
  title: string;
  description?: string;
  /** Seconds. */
  duration?: number;
  narrated?: boolean;
  /** Empty for a performance flow that was measured and not recorded. */
  videos: VideoSource[];
  poster?: string;
  chapters: Chapter[];
  recording: Recording;
  script?: Script;
  spec?: Spec;
  /** What the take measured, when it was a performance flow. */
  perfcue?: Perfcue;
  prompt?: string;
};

export type VideoSource = { src: string; type?: string };

export type Chapter = {
  /** Seconds on the bundled video's clock; without a video, from the start of the first chapter. */
  at: number;
  end?: number;
  title: string;
  subtitle?: string;
};

export type Recording = {
  recordedAt?: string;
  target?: string;
  git?: { branch?: string; commit?: string; dirty?: boolean; remote?: string };
  /** Repo-relative path of the committed flow. */
  flow?: string;
  composer?: Environment & { version?: string };
  edge?: Environment;
  title?: string;
  description?: string;
  mdl?: string;
  app?: string;
  template?: string;
};

export type Environment = { url?: string; environment?: string };

export type Script = { path: string; file?: string; source: string };

/** What a performance flow measured: one result, with a stage per step of the flow. */
export type Perfcue = { file?: string; result: TestResult };

/** The `.mdl` test the flow was written from, as source lines with each step's span. */
export type Spec = {
  /** Repo-relative path of the `.mdl` file. */
  path: string;
  /** The test's id, e.g. `QA-1`. */
  test: string;
  /** 1-based line number of `lines[0]` in the file. */
  line: number;
  lines: string[];
  steps: SpecStep[];
};

export type SpecStep = {
  name: string;
  /** Index into `lines` of the step's first and last line. */
  start: number;
  end: number;
  /** The chapter this step was recorded as, when the take ran it on camera. */
  chapter?: number;
};
