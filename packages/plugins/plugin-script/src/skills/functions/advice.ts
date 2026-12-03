//
// Copyright 2026 DXOS.org
//

/**
 * Advice on a script WriteScript just wrote, for the agent to read before it runs it: a script that reads a feed
 * without a pipeline is not written the recommended way. It is advice, not a rejection, since the user may
 * have asked for exactly that; undefined when there is nothing to say.
 */
export const adviseScript = (source: string): string | undefined => {
  if (!/\bFeed\.query\(/.test(source)) {
    return undefined;
  }
  if (/\bPipeline\.run\(/.test(source)) {
    return undefined;
  }
  return [
    'This script reads a feed but is not written the recommended way: it processes the items by hand: stream them',
    'through a @dxos/pipeline pipeline drained by Pipeline.run. Unless the user asked for a different approach,',
    "rewrite it in the shape of the script over a feed in WriteScript's description before running it.",
  ].join(' ');
};
