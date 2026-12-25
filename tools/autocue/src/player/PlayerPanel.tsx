//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Pane from '@dxos/plugin-deck/Pane';
import { type Autocue } from '@dxos/qa';
import * as Layout from '@dxos/react-ui/Layout';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';

import { ChapterList } from './ChapterList.tsx';
import { CopyBlock, Slate, useCopy } from './Details.tsx';
import { MetricsView } from './MetricsView.tsx';
import { SpecView } from './SpecView.tsx';

export const PLAYER_VIEWS = ['chapters', 'metrics', 'spec', 'recording', 'prompt', 'script'] as const;

export type PlayerView = (typeof PLAYER_VIEWS)[number];

export const isPlayerView = (value: unknown): value is PlayerView =>
  typeof value === 'string' && PLAYER_VIEWS.some((view) => view === value);

/** The side panel's views, as tabs (the player's own panel) or companions (a host's, e.g. Composer's). */
export const PLAYER_VIEW_TABS: (Pane.Tab & { id: PlayerView })[] = [
  { id: 'chapters', icon: 'ph--list-numbers--regular', label: 'Chapters' },
  { id: 'metrics', icon: 'ph--gauge--regular', label: 'Metrics' },
  { id: 'spec', icon: 'ph--file-code--regular', label: 'Spec' },
  { id: 'recording', icon: 'ph--info--regular', label: 'Recording' },
  { id: 'prompt', icon: 'ph--robot--regular', label: 'Prompt' },
  { id: 'script', icon: 'ph--code--regular', label: 'Script' },
];

/** Whether a demo has content for a view; the chapters and the recording are always there. */
export const hasView = (demo: Autocue.Demo | undefined, view: PlayerView) =>
  (view !== 'metrics' || !!demo?.perfcue) &&
  (view !== 'spec' || !!demo?.spec) &&
  (view !== 'prompt' || !!demo?.prompt) &&
  (view !== 'script' || !!demo?.script);

export type PlayerPanelProps = {
  demo: Autocue.Demo;
  view: PlayerView;
  /** Index of the chapter under the playhead; -1 is the intro. */
  chapter: number;
  /** Seeks to a chapter; -1 seeks to the start. */
  onSelectChapter: (index: number) => void;
};

/** One view of the side panel: the chapter list, the metrics, the spec, the recording's details, its prompt or its script. */
export const PlayerPanel = ({ demo, view, chapter, onSelectChapter }: PlayerPanelProps) => {
  const { copied, copy } = useCopy();
  switch (view) {
    case 'chapters':
      return <ChapterList chapters={demo.chapters} current={chapter} onSelect={onSelectChapter} />;
    case 'metrics':
      return demo.perfcue ? (
        <MetricsView perfcue={demo.perfcue} chapters={demo.chapters} current={chapter} onSelect={onSelectChapter} />
      ) : (
        <Missing>This demo has no metrics.</Missing>
      );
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

export type PlayerTabsProps = PlayerPanelProps & {
  onViewChange: (view: PlayerView) => void;
  /** The plank (or companion) whose attention the tabs follow: the selected tab is primary while it is attended. */
  attendableId: string;
};

/**
 * The side panel: a tab bar over the views the demo has content for, and the chosen view (its chapters when the demo
 * lacks it). The player's own panel, and the single companion a host such as Composer shows beside its plank.
 */
export const PlayerTabs = ({ view, onViewChange, attendableId, ...props }: PlayerTabsProps) => {
  const tabs = PLAYER_VIEW_TABS.filter(({ id }) => hasView(props.demo, id));
  const current = tabs.some((tab) => tab.id === view) ? view : 'chapters';
  return (
    <>
      <Pane.Toolbar>
        <Pane.Tabs
          attendableId={attendableId}
          tabs={tabs}
          // Past three, inactive tabs show their icon only, as Composer's companion does, so all stay in view.
          maxTabs={3}
          value={current}
          onValueChange={(id) => isPlayerView(id) && onViewChange(id)}
        />
      </Pane.Toolbar>
      <Pane.Content asChild>
        <ScrollArea.Root orientation='vertical'>
          <ScrollArea.Viewport>
            <PlayerPanel {...props} view={current} />
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </Pane.Content>
    </>
  );
};

/** The side panel on its own, e.g. as a host's companion beside the plank playing the demo. */
export const PlayerSidePanel = (props: PlayerTabsProps) => (
  <Pane.Root classNames='h-full min-h-0'>
    <PlayerTabs {...props} />
  </Pane.Root>
);

const Missing = ({ children }: { children: string }) => (
  <Layout.Flex center classNames='p-4 text-center text-fg-muted' role='status'>
    {children}
  </Layout.Flex>
);
