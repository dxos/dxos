//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { type Commit, type Source } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as Typography from '@dxos/react-ui/Typography';
import { mx } from '@dxos/ui-theme';

import { useCommits } from './Commits.tsx';

const TIME = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

/** The pull request a squashed commit names at the end of its title. */
const PULL_REQUEST = /^(.*)\(#(\d+)\)\s*$/;

export type CommitTextProps = { commit: Commit; repository: string; classNames?: string };

/** A commit in two lines: what it did, and which, whose and when. */
export const CommitText = ({ commit, repository, classNames }: CommitTextProps) => {
  const { hash, title, author, committedAt } = commit;
  const url = `https://github.com/${repository}`;
  const [, text = title, pullRequest] = PULL_REQUEST.exec(title) ?? [];
  return (
    <div className={mx('min-w-0 leading-tight', classNames)}>
      <Layout.Flex gap='xs' classNames='min-w-0'>
        <span className='truncate' title={title}>
          {text.trim()}
        </span>
        {pullRequest && (
          <Typography.Link href={`${url}/pull/${pullRequest}`} classNames='shrink-0'>
            #{pullRequest}
          </Typography.Link>
        )}
      </Layout.Flex>
      <div className='truncate text-xs text-fg-muted'>
        <Typography.Link href={`${url}/commit/${hash}`} classNames='font-mono'>
          {hash.slice(0, 7)}
        </Typography.Link>
        {` · ${author} · ${TIME.format(new Date(committedAt))}`}
      </div>
    </div>
  );
};

CommitText.displayName = 'CommitText';

export type RunCommitProps = { source: Source; classNames?: string };

/** The title and the author of the commit a run tested, beside its hash; nothing when they are not known. */
export const RunCommit = ({ source, classNames }: RunCommitProps) => {
  const { history, loading } = useCommits();
  const commit = history.get(source.commit);
  // A blank line keeps the room while the commits are read, so what is below does not jump.
  return commit || loading ? (
    <span className={mx('block max-w-64 whitespace-normal wrap-anywhere', classNames)}>
      {commit ? `${commit.title} · ${commit.author}` : '\u00a0'}
    </span>
  ) : null;
};

RunCommit.displayName = 'RunCommit';
