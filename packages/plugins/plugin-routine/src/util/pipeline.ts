//
// Copyright 2026 DXOS.org
//

/**
 * Where a pipeline (a routine whose action is a Script over a feed) stands, from first request to running:
 * - `draft`: its script is empty.
 * - `untested`: the script is written and has not run.
 * - `failing`: its last run failed.
 * - `tested`: its last run passed, and nothing runs it yet.
 * - `live`: deployed, so every new item in its feed runs it.
 */
export type PipelineState = 'draft' | 'untested' | 'failing' | 'tested' | 'live';

export type PipelineFacts = {
  /** Whether the script has any source. */
  readonly built: boolean;
  /** Whether a trigger is switched on. */
  readonly deployed: boolean;
  /** How the newest finished run ended; undefined when none has. */
  readonly lastRun?: 'success' | 'failure';
};

/** Derived rather than stored, so a pipeline's state cannot disagree with its script, trigger and history. */
export const pipelineState = ({ built, deployed, lastRun }: PipelineFacts): PipelineState => {
  if (!built) {
    return 'draft';
  }
  // A failing run outranks deployment: a deployed pipeline that fails is the state to act on.
  if (lastRun === 'failure') {
    return 'failing';
  }
  if (deployed) {
    return 'live';
  }
  return lastRun === 'success' ? 'tested' : 'untested';
};
