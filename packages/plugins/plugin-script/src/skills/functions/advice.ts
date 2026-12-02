//
// Copyright 2026 DXOS.org
//

/**
 * Advice on a script WriteScript just wrote, for the agent to read before it runs it: a script that reads a feed
 * without a cursor or a pipeline is not written the recommended way. It is advice, not a rejection, since the user may
 * have asked for exactly that; undefined when there is nothing to say.
 */
export const adviseScript = (source: string): string | undefined => {
  if (!/\bFeed\.query\(/.test(source)) {
    return undefined;
  }
  const missing = [
    ...(/\bFeed\.CursorAnnotation\b/.test(source) && /\bFeed\.getCursor\(/.test(source)
      ? []
      : [
          'it reads the whole feed on every run: read from the cursor kept on the object it writes, and save the new cursor',
        ]),
    ...(/\bPipeline\.run\(/.test(source)
      ? []
      : ['it processes the items by hand: stream them through a @dxos/pipeline pipeline drained by Pipeline.run']),
  ];
  if (missing.length === 0) {
    return undefined;
  }
  return [
    `This script reads a feed but is not written the recommended way: ${missing.join('; ')}.`,
    'A script is kept and runs again, by hand or from a routine, even one the user asked to run now, so a recount',
    'is not a one-off. Unless the user asked for a different approach, rewrite it in the shape of the script over a',
    "feed in WriteScript's description before running it.",
  ].join(' ');
};
