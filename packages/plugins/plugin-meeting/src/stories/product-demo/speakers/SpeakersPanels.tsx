//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import * as Layout from '@dxos/react-ui/Layout';

import { type Demo, type DemoArgs, DemoControl, DemoLegend, demoBoundaries, useDemo } from '../harness.ts';

type PaneProps = PropsWithChildren<{ label?: string; attendableId: string; testId: string }>;

/** One half of the screen, an attention target as a plank is in the app, so the toolbars inside it enable. */
const Pane = ({ label, attendableId, testId, children }: PaneProps) => {
  const attention = useAttentionAttributes(attendableId);
  return (
    <div className='flex min-h-0 min-w-0 flex-col' data-testid={testId}>
      {label && (
        <div
          className='shrink-0 border-b border-separator px-3 py-1 text-xs font-medium text-description'
          data-testid={`${testId}.label`}
        >
          {label}
        </div>
      )}
      <Layout.Flex column grow classNames='min-h-0 min-w-0' {...attention}>
        {children}
      </Layout.Flex>
    </div>
  );
};

export type SpeakersPanelsProps = DemoArgs & { demo: Demo };

/**
 * The speakers story's screen: the meeting as Composer shows it on the left, and on the right the call it is for, as
 * plugin-calls shows a room: the lobby until Play joins it, then a tile for every participant.
 */
export const SpeakersPanels = ({ demo, call, model }: SpeakersPanelsProps) => {
  const state = useDemo(demo, { call, model });
  const meeting = state.scene?.meeting;
  const roomId = meeting && Obj.getURI(meeting);
  // The room's own attention target, so the meeting's toolbar and the call's do not answer for each other.
  const callData = useMemo(() => roomId && { subject: { roomId }, attendableId: `${roomId}#call` }, [roomId]);
  return (
    <div className='grid h-dvh w-dvw grid-rows-[minmax(0,1fr)_auto]' data-testid='product-demo.panels'>
      <div className='grid min-h-0 grid-cols-2 divide-x divide-separator'>
        {meeting && roomId && callData && (
          <>
            <Pane attendableId={roomId} testId='product-demo.meeting'>
              <Surface.Surface type={AppSurface.Article} data={{ subject: meeting, attendableId: roomId }} limit={1} />
            </Pane>
            <Pane
              label={call === 'real' ? 'Call: RealtimeKit on EDGE preview' : 'Call: simulated'}
              attendableId={callData.attendableId}
              testId='product-demo.artifact'
            >
              <Surface.Surface type={AppSurface.Article} data={callData} limit={1} />
            </Pane>
          </>
        )}
      </div>
      <div className='flex items-center justify-between gap-4 border-t border-separator bg-base-surface px-3 py-2'>
        <DemoControl state={state} />
        <DemoLegend boundaries={demoBoundaries(demo, { call, model })} />
      </div>
    </div>
  );
};
