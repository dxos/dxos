//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import React, { type ComponentType, useState } from 'react';

import { type QaService } from '@dxos/qa';
import { makeMemoryClient, seedReports } from '@dxos/qa/testing';

import { type DashboardProps, type DashboardView, DEFAULT_VIEW, type Selection } from '#model';

import { CommitsProvider } from '../components/Commits/index.ts';

/** The seeded service, for a story that reads a run or a test's history. */
export const seedClient: QaService.Reader = makeMemoryClient(seedReports());

const matrix = Effect.runSync(seedClient.getMatrix({}));

export type DashboardStoryProps = {
  dashboard: ComponentType<DashboardProps>;
  view?: Partial<DashboardView>;
  selection?: Selection;
};

/** Holds the state a container would, over the seeded runs. */
export const DashboardStory = ({ dashboard: Dashboard, view: initial, selection: selected }: DashboardStoryProps) => {
  const [view, setView] = useState<DashboardView>({ ...DEFAULT_VIEW, ...initial });
  const [selection, setSelection] = useState(selected);
  return (
    <CommitsProvider client={seedClient} runs={matrix.runs}>
      <Dashboard
        matrix={matrix}
        view={view}
        onViewChange={setView}
        selection={selection}
        onSelectionChange={setSelection}
      />
    </CommitsProvider>
  );
};
