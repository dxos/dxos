//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Filter } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { Outline } from '@dxos/types';

import { type Demo, type DemoArgs, type DemoCellSpec, DemoPanels, type Scene, makeArticle } from '../harness.ts';

const OutlineArticle = makeArticle('summary-demo.outline');

/** The meeting's outline, as Composer's outliner shows it. */
const useCells = ({ space, meeting }: Scene): DemoCellSpec[] => {
  const outlines: Outline.Outline[] = useQuery(space.db, Filter.type(Outline.Outline));
  const attached = new Set(meeting.attachments?.map((ref) => ref.target?.id));
  return outlines
    .filter((outline) => attached.has(outline.id))
    .map((outline) => ({ object: outline, component: OutlineArticle }));
};

export type SummaryPanelsProps = DemoArgs & { demo: Demo };

/** The summary story's screen: the transcript, the call's four people, and the outline that follows what they say. */
export const SummaryPanels = (props: SummaryPanelsProps) => <DemoPanels {...props} room useCells={useCells} />;
