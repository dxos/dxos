//
// Copyright 2026 DXOS.org
//

import React from 'react';

import type * as Pane from '@dxos/plugin-deck/Pane';
import * as Layout from '@dxos/react-ui/Layout';

import { ChapterList } from './ChapterList.tsx';
import { CopyBlock, Slate, useCopy } from './Details.tsx';
import { SpecView } from './SpecView.tsx';
import { type Demo } from './types.ts';

export const PLAYER_VIEWS = ['chapters', 'spec', 'recording', 'prompt', 'script'] as const;

export type PlayerView = (typeof PLAYER_VIEWS)[number];

export const isPlayerView = (value: unknown): value is PlayerView =>
  typeof value === 'string' && PLAYER_VIEWS.some((view) => view === value);

/** The side panel's views, as tabs (the player's own panel) or companions (a host's, e.g. Composer's). */
export const PLAYER_VIEW_TABS: (Pane.Tab & { id: PlayerView })[] = [
  { id: 'chapters', icon: 'ph--list-numbers--regular', label: 'Chapters' },
  { id: 'spec', icon: 'ph--file-code--regular', label: 'Spec' },
  { id: 'recording', icon: 'ph--info--regular', label: 'Recording' },
  { id: 'prompt', icon: 'ph--robot--regular', label: 'Prompt' },
  { id: 'script', icon: 'ph--code--regular', label: 'Script' },
];

/** Whether a demo has content for a view; the chapters and the recording are always there. */
export const hasView = (demo: Demo | undefined, view: PlayerView) =>
  (view !== 'spec' || !!demo?.spec) && (view !== 'prompt' || !!demo?.prompt) && (view !== 'script' || !!demo?.script);

export type PlayerPanelProps = {
  demo: Demo;
  view: PlayerView;
  /** Index of the chapter under the playhead; -1 is the intro. */
  chapter: number;
  /** Seeks to a chapter; -1 seeks to the start. */
  onSelectChapter: (index: number) => void;
};

/** One view of the side panel: the chapter list, the spec, the recording's details, its prompt or its script. */
export const PlayerPanel = ({ demo, view, chapter, onSelectChapter }: PlayerPanelProps) => {
  const { copied, copy } = useCopy();
  switch (view) {
    case 'chapters':
      return <ChapterList chapters={demo.chapters} current={chapter} onSelect={onSelectChapter} />;
    case 'spec':
      return demo.spec ? (
        <SpecView spec={demo.spec} current={chapter} onSelect={onSelectChapter} />
      ) : (
        <Missing>This demo has no spec.</Missing>
      );
    case 'recording':
      return <Slate demo={demo} />;
    case 'prompt':
      return demo.prompt ? (
        <CopyBlock
          title='Run it yourself'
          text={demo.prompt}
          copied={copied === 'prompt'}
          onCopy={() => void copy('prompt', demo.prompt ?? '')}
        />
      ) : (
        <Missing>This demo has no prompt.</Missing>
      );
    case 'script':
      return demo.script ? (
        <CopyBlock
          title={demo.script.path}
          text={demo.script.source}
          copied={copied === 'script'}
          onCopy={() => void copy('script', demo.script?.source ?? '')}
        />
      ) : (
        <Missing>This demo has no script.</Missing>
      );
  }
};

const Missing = ({ children }: { children: string }) => (
  <Layout.Flex center classNames='p-4 text-center text-fg-muted' role='status'>
    {children}
  </Layout.Flex>
);
