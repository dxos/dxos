//
// Copyright 2026 DXOS.org
//

import type * as Protocol from '../workspace/Protocol.ts';

/** One entry of a list of things to compare, as the compare picker and the repository's menu show it. */
export type Choice = {
  readonly id: string;
  readonly label: string;
  readonly description?: string;
  readonly icon: string;
  readonly compare: Protocol.Comparison;
};

export const shortRef = (ref: string): string => ref.replace(/^origin\//, '');

/** What can be compared against `against`: the working tree, each open pull request, then each branch. */
export const headChoices = (refs: Protocol.Refs | undefined, against: string): Choice[] => [
  {
    id: 'worktree',
    label: 'Working tree',
    description: refs?.current,
    icon: 'ph--pencil-simple--regular',
    compare: { _tag: 'Worktree', base: against },
  },
  ...(refs?.pulls ?? []).map((candidate): Choice => ({
    id: `pull:${candidate.number}`,
    label: `#${candidate.number} ${candidate.title}`,
    description: `${candidate.head} → ${candidate.base}`,
    icon: 'ph--git-pull-request--regular',
    compare: { _tag: 'Pull', number: candidate.number },
  })),
  ...(refs?.branches ?? []).map((branch): Choice => ({
    id: `head:${branch}`,
    label: branch,
    icon: 'ph--git-branch--regular',
    compare: { _tag: 'Refs', base: against, head: branch },
  })),
];

/**
 * `choices` filtered by what was typed, at most 100. Only open pull requests are listed, so a number typed
 * in (`123` or `#123`) also offers that pull request, a merged one included.
 */
export const filterChoices = (choices: readonly Choice[], query: string, offerTypedPull: boolean): Choice[] => {
  const needle = query.trim().toLowerCase();
  const typed = offerTypedPull ? /^#?(\d+)$/.exec(needle)?.[1] : undefined;
  const matching = needle ? choices.filter((choice) => choice.label.toLowerCase().includes(needle)) : choices;
  return [
    ...(typed && !matching.some((choice) => choice.id === `pull:${typed}`)
      ? [
          {
            id: `pull:${typed}`,
            label: `#${typed}`,
            description: 'Pull request',
            icon: 'ph--git-pull-request--regular',
            compare: { _tag: 'Pull', number: Number(typed) },
          } satisfies Choice,
        ]
      : []),
    ...matching,
  ].slice(0, 100);
};
