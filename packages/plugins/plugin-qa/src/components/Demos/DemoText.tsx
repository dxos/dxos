//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Source } from '@dxos/qa';

import { useCommits } from '../Commits/index.ts';
import { type DemoFlow } from './summary.ts';

/** A flow in one line: its id in the spec, and its title where that is known. */
export const FlowName = ({ flow: { id, test, title } }: { flow: DemoFlow }) => (
  <span className='min-w-0 truncate' title={title ? `${title} (${id})` : id}>
    <span className='font-mono text-fg-muted'>{test}</span>
    {title && ` ${title}`}
  </span>
);

FlowName.displayName = 'FlowName';

/** The commit a demo was recorded at in one line: its title and author, or its hash where they are not known. */
export const DemoCommit = ({ source }: { source: Source }) => {
  const commit = useCommits().history.get(source.commit);
  const text = commit && `${commit.title} · ${commit.author}`;
  return text ? (
    <span className='min-w-0 truncate' title={text}>
      {text}
    </span>
  ) : (
    <span className='font-mono'>{source.commit.slice(0, 7)}</span>
  );
};

DemoCommit.displayName = 'DemoCommit';
