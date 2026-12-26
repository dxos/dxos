//
// Copyright 2026 DXOS.org
//

import React, { useEffect, useMemo, useRef } from 'react';

import * as Field from '@dxos/react-ui/Field';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Status from '@dxos/react-ui/Status';
import { type DiffLineTarget, findDiffLine } from '@dxos/ui-editor';

import { GitHubNamespace } from '../../namespace.ts';
import { type PatchFile } from '../../walkthrough/patch.ts';
import { WalkthroughView } from '../WalkthroughView/index.ts';
import { type FileNode, diffFence } from './files.ts';
import { FileTree } from './FileTree.tsx';

export type PullRequestFilesProps = {
  /** Undefined while the diff is loading. */
  tree?: FileNode;
  /** The file on screen. */
  file?: PatchFile;
  /** The line of the file to bring into view. */
  line?: Pick<DiffLineTarget, 'side' | 'line'>;
  reviewed: ReadonlySet<string>;
  total: number;
  /** Shown in place of the files when the diff could not be read. */
  error?: string;
  onSelect: (path: string) => void;
  onReviewedChange: (path: string, reviewed: boolean) => void;
  onLineComment?: (target: DiffLineTarget, anchor: HTMLElement) => void;
};

/** How long after a file opens its line is kept in view, in milliseconds; past it, the reader's scroll wins. */
const REVEAL_PERIOD = 1_000;

/**
 * Every changed file, one at a time: the file's diff rendered as a walkthrough chunk, beside a rail
 * listing the changed files as a tree the reader checks off as they go.
 */
export const PullRequestFiles = ({
  tree,
  file,
  line,
  reviewed,
  total,
  error,
  onSelect,
  onReviewedChange,
  onLineComment,
}: PullRequestFilesProps) => {
  const { t } = Hooks.useTranslation(GitHubNamespace.key);
  const fence = useMemo(() => (file && file.hunks.length > 0 ? diffFence(file) : undefined), [file]);

  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !fence || !line) {
      return;
    }
    // The editor renders the diff after mount, and renders it again once it has measured its width.
    const reveal = () => findDiffLine(root, line)?.scrollIntoView({ block: 'center' });
    reveal();
    const observer = new MutationObserver(reveal);
    observer.observe(root, { childList: true, subtree: true });
    const timeout = setTimeout(() => observer.disconnect(), REVEAL_PERIOD);
    return () => {
      clearTimeout(timeout);
      observer.disconnect();
    };
  }, [fence, line]);

  if (error) {
    return (
      <Status.Empty icon='ph--warning--regular' classNames='dx-expand'>
        {error}
      </Status.Empty>
    );
  }
  if (!tree) {
    return <Status.Empty classNames='dx-expand'>{t('files-loading.message')}</Status.Empty>;
  }

  return (
    <Layout.Grid ref={rootRef} grow cols={['fill', '18rem']} data-testid='pull-request.files'>
      {fence ? (
        // Keyed by file so the next file opens at its top rather than at the previous one's scroll.
        <WalkthroughView key={file?.path} value={fence} onLineComment={onLineComment} />
      ) : (
        <Status.Empty classNames='dx-expand'>{t(file ? 'file-no-diff.message' : 'no-files.message')}</Status.Empty>
      )}
      <ScrollArea.Root classNames='border-s border-separator-subtle'>
        <ScrollArea.Viewport classNames='p-2'>
          <Field.Root>
            <Field.Label classNames='px-2'>{t('files-reviewed.label', { reviewed: reviewed.size, total })}</Field.Label>
          </Field.Root>
          <FileTree
            root={tree}
            selected={file?.path}
            reviewed={reviewed}
            onSelect={onSelect}
            onReviewedChange={onReviewedChange}
          />
        </ScrollArea.Viewport>
      </ScrollArea.Root>
    </Layout.Grid>
  );
};
