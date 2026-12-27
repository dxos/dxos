//
// Copyright 2026 DXOS.org
//

// Enumerates the executable `test QA-n` blocks and the `suite` blocks that group them across the repo's `.mdl` specs
// (the Deus.QA dialect, `lang/qa.mdl`). Deliberately regex-based rather than a real parser: the block grammar is still
// settling, and a listing that breaks on an unparsed field is worse than one that reports what it found.

const STAGES = ['before', 'steps', 'after'] as const;

type Stage = (typeof STAGES)[number];

export type StageCounts = Record<Stage, number>;

export type QaTest = {
  file: string;
  /** Of the block's header, from 1. */
  line: number;
  plugin: string;
  id: string;
  title: string;
  status: string;
  actors: string;
  /** Per stage, so a partial run's size is visible; `steps` is the test, the other two are fixture. */
  stages: StageCounts;
  covers: string;
  tags: string[];
  /** The specs that run it unattended, each `<package>:<file>#<full test title>`. */
  automated: string[];
};

export type TestRef = { plugin: string; id: string };

export type QaSuite = {
  file: string;
  /** Of the block's header, from 1. */
  line: number;
  plugin: string;
  id: string;
  title: string;
  tags: string[];
  tests: TestRef[];
};

type Block = { file: string; line: number; plugin: string; id: string; title: string; body: string };

/** Steps per stage. A stage header sits at two spaces; its steps are `- name:`/`- do:` at four. */
const countStages = (body: string): StageCounts => {
  const counts: StageCounts = { before: 0, steps: 0, after: 0 };
  let stage: Stage | undefined;
  for (const line of body.split('\n')) {
    const header = line.match(/^ {2}(\w+):\s*$/);
    if (header) {
      stage = STAGES.find((candidate) => candidate === header[1]);
      continue;
    }
    if (stage && /^ {4}- +(?:name|do):/.test(line)) {
      counts[stage]++;
    }
  }
  return counts;
};

/** The short name a test or suite is addressed by: `markdown` for plugin-document, `app` for APP.mdl. */
export const shortName = (file: string): string =>
  file.match(/plugin-([\w-]+)\//)?.[1] ?? (file.endsWith('APP.mdl') ? 'app' : file.replace(/\.mdl$/, ''));

const parseList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const lineAt = (text: string, offset: number): number => text.slice(0, offset).split('\n').length;

/** Blocks of one kind in a document. Several blocks may share one fence, so headers are matched per line. */
const parseBlocks = (text: string, file: string, kind: string): Block[] =>
  [...text.matchAll(/```mdl\n([\s\S]*?)```/g)].flatMap(({ index: from, 1: fence }) => {
    // The fence's own line comes first, so its content starts on the next.
    const firstLine = lineAt(text, from) + 1;
    const headers = [...fence.matchAll(new RegExp(`^${kind}\\s+([\\w.-]+)\\s*(?::\\s*(.*))?$`, 'gm'))];
    return headers.map((header, index) => ({
      file,
      line: firstLine + lineAt(fence, header.index) - 1,
      plugin: shortName(file),
      id: header[1],
      title: (header[2] ?? '').trim(),
      body: fence.slice(header.index, headers[index + 1]?.index ?? fence.length),
    }));
  });

const parseAutomated = (body: string): string[] =>
  [...(body.match(/^ {2}automated:\s*\n((?: {4}.*(?:\n|$))+)/m)?.[1] ?? '').matchAll(/^ {4}- +(.+?)\s*$/gm)].map(
    ([, entry]) => entry,
  );

export const parseTests = (text: string, file: string): QaTest[] =>
  parseBlocks(text, file, 'test').map(({ body, ...block }) => ({
    ...block,
    status: body.match(/^\s*status:\s*(\w+)/m)?.[1] ?? 'unverified',
    actors: body.match(/^\s*actors:\s*([\w|\s]+?)\s*$/m)?.[1]?.trim() ?? 'both',
    stages: countStages(body),
    covers: body.match(/^\s*covers:\s*\[(.*?)\]/m)?.[1] ?? '',
    tags: parseList(body.match(/^\s*tags:\s*\[(.*?)\]/m)?.[1]),
    automated: parseAutomated(body),
  }));

export const parseSuites = (text: string, file: string): QaSuite[] =>
  parseBlocks(text, file, 'suite').map(({ body, ...block }) => ({
    ...block,
    tags: parseList(body.match(/^\s*tags:\s*\[(.*?)\]/m)?.[1]),
    // A bare `QA-1` is this document's test; `markdown:QA-1` names another plugin's.
    tests: parseList(body.match(/^\s*tests:\s*\[(.*?)\]/m)?.[1]).map((ref) => {
      const [plugin, id] = ref.includes(':') ? ref.split(':') : [block.plugin, ref];
      return { plugin, id };
    }),
  }));

/**
 * A dialect definition (`org.dxos.spec.*`) carries example tests to document its own syntax; those are illustrations,
 * not plans, and listing them as runnable is a trap.
 */
export const isDialect = (text: string): boolean => /^id:\s*org\.dxos\.spec\./m.test(text.split('---')[1] ?? '');
