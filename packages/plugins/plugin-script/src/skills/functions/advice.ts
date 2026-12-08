//
// Copyright 2026 DXOS.org
//

/** A feed read item by item rather than through a pipeline. */
const loopsOverFeed = (source: string): boolean => /\bFeed\.query\(/.test(source) && !/\bPipeline\.run\(/.test(source);

/** A type or operation looked up by DXN while the script runs, rather than imported. */
const looksUpByDxn = (source: string): boolean =>
  /\bDatabase\.resolve\(\s*(URI\.make\(\s*)?['"`]dxn:/.test(source) || /\bFilter\.type\(\s*DXN\.make\(/.test(source);

/** A reference read without loading it first, which a run on EDGE (where nothing is loaded yet) reads as missing. */
const readsUnloadedRefs = (source: string): boolean => /\.resolve(Tasks|Milestones)\(/.test(source);

/**
 * Advice on a script WriteScript just wrote, for the agent to read before it runs it: where it is not written the
 * recommended way. It is advice, not a rejection, since the user may have asked for exactly that; undefined when there
 * is nothing to say.
 */
export const adviseScript = (source: string): string | undefined => {
  const advice = [
    ...(loopsOverFeed(source)
      ? [
          [
            'This script reads a feed but is not written the recommended way: it processes the items by hand: stream them',
            'through a @dxos/pipeline pipeline drained by Pipeline.run. Unless the user asked for a different approach,',
            "rewrite it in the shape of the script over a feed in WriteScript's description before running it.",
          ].join(' '),
        ]
      : []),
    ...(looksUpByDxn(source)
      ? [
          [
            'This script looks up a type or operation by DXN while it runs. Import it instead, at the top of the module:',
            "`import Task from 'dxn:<typename>' with { type: 'dx-type' };` or",
            "`import SetRange from 'dxn:<operation key>' with { type: 'dx-operation' };`.",
          ].join(' '),
        ]
      : []),
    ...(readsUnloadedRefs(source)
      ? [
          [
            'This script reads a task list with resolveTasks (or resolveMilestones), which returns only the entries already',
            'in memory. A deployed run on EDGE starts with none loaded, reads the list as empty and repeats work an earlier',
            'run did. Use `yield* TaskSet.loadTasks(taskSet)` (or loadMilestones) instead.',
          ].join(' '),
        ]
      : []),
  ];
  return advice.length > 0 ? advice.join('\n') : undefined;
};
