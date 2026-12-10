//
// Copyright 2026 DXOS.org
//

//
// The pipeline cases scan the source text. The package ships no TypeScript parser
// (esbuild-wasm transpiles but exposes no syntax tree, and the `typescript` package is too large to load in the app),
// so they match parentheses, skipping strings, template literals and comments, and look for a narrow set of calls.
// They catch the shapes agents wrote, not every way to write them.
//

/** Calls that do per-item work: write to the space, invoke an operation, or ask the model. */
const PER_ITEM_WORK =
  /\b(?:db\.add|Database\.add|addTask|Obj\.update|Operation\.invoke|buildContactGraph|generateText|generateObject)\s*\(/;

/** The index of the parenthesis that closes the one at `open`, or -1; skips strings and comments. */
const closingParen = (source: string, open: number): number => {
  let depth = 0;
  for (let index = open; index < source.length; index++) {
    const char = source[index];
    if (char === "'" || char === '"' || char === '`') {
      index++;
      while (index < source.length && source[index] !== char) {
        index += source[index] === '\\' ? 2 : 1;
      }
    } else if (char === '/' && source[index + 1] === '/') {
      index = source.indexOf('\n', index);
      if (index === -1) {
        return -1;
      }
    } else if (char === '/' && source[index + 1] === '*') {
      index = source.indexOf('*/', index) + 1;
      if (index === 0) {
        return -1;
      }
    } else if (char === '(') {
      depth++;
    } else if (char === ')' && --depth === 0) {
      return index;
    }
  }
  return -1;
};

/** The text inside the call parentheses that start at or after `from`. */
const callArguments = (source: string, from: number): string | undefined => {
  const open = source.indexOf('(', from);
  const close = open === -1 ? -1 : closingParen(source, open);
  return close === -1 ? undefined : source.slice(open + 1, close);
};

/** Each `.pipe(...)` argument list in the source that drains through `Pipeline.run`. */
const pipelineChains = (source: string): string[] =>
  [...source.matchAll(/\.pipe\s*\(/g)].flatMap((match) => {
    const chain = callArguments(source, match.index);
    return chain !== undefined && /\bPipeline\.run\s*\(/.test(chain) ? [chain] : [];
  });

/** A chain whose first step is `Pipeline.run`, with per-item work in its arguments: the work sits in the sink. */
const workInSink = (chain: string): boolean => {
  const run = chain.search(/\bPipeline\.run\s*\(/);
  const options = callArguments(chain, run);
  return chain.slice(0, run).trim() === '' && options !== undefined && PER_ITEM_WORK.test(options);
};

/**
 * A stream built from a whole-feed `Feed.query` read, either directly or through a variable that holds it, whose
 * chain does per-item work. A whole-feed read that only feeds context (who the user corresponds with) or a recount
 * that writes nothing per item is let through.
 */
const workOverWholeFeed = (source: string): boolean => {
  const wholeFeed = [...source.matchAll(/\b(?:const|let)\s+(\w+)\b[^=;]*=\s*(?:yield\*\s*)?Feed\.query\s*\(/g)].map(
    ([, name]) => name,
  );
  return [...source.matchAll(/\bStream\.fromIterable\s*\(/g)].some((match) => {
    const items = callArguments(source, match.index)?.trim() ?? '';
    const fromFeed = /\bFeed\.query\s*\(/.test(items) || wholeFeed.includes(items);
    if (!fromFeed) {
      return false;
    }
    const rest = source.slice(match.index);
    const pipe = rest.match(/^Stream\.fromIterable\s*\([\s\S]*?\)\s*\.pipe\s*\(/);
    const chain = pipe ? callArguments(rest, pipe[0].length - 1) : undefined;
    return chain !== undefined && PER_ITEM_WORK.test(chain);
  });
};

/** A feed read item by item rather than through a pipeline. */
const loopsOverFeed = (source: string): boolean => /\bFeed\.query\(/.test(source) && !/\bPipeline\.run\(/.test(source);

/** A type or operation looked up by DXN while the script runs, rather than imported. */
const looksUpByDxn = (source: string): boolean =>
  /\bDatabase\.resolve\(\s*(URI\.make\(\s*)?['"`]dxn:/.test(source) || /\bFilter\.type\(\s*DXN\.make\(/.test(source);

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
    ...(pipelineChains(source).some(workInSink)
      ? [
          [
            'This pipeline does its per-item work in the sink of Pipeline.run, with no stage before it, so the user sees',
            'no stage counts. Move the work into named stages: Stage.map (or Stage.filter), or the ready-made',
            "InboxStage.contacts / InboxStage.summaries / InboxStage.tasks from '@dxos/pipeline-email'. The sink may at",
            'most collect what reaches it.',
          ].join(' '),
        ]
      : []),
    ...(workOverWholeFeed(source)
      ? [
          [
            'This pipeline streams a whole-feed Feed.query read, so every run works on every item again (and asks the',
            'model again). Per-item work must read through `Source.feed(feed, { name, cursor, filter }, (items) => items.pipe(...))`',
            'from @dxos/pipeline, so each run sees only the items that arrived since the last. A whole-feed read is fine',
            'only for context a stage looks up, such as `InboxStage.correspondents(feed, owner)`, or a recount that writes once.',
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
  ];
  return advice.length > 0 ? advice.join('\n') : undefined;
};
