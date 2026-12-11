//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import * as Layout from '@dxos/react-ui/Layout';
import { Message } from '@dxos/types';
import { mx } from '@dxos/ui-theme';

import { ProcessTracePanel } from '../../ProcessTracePanel.tsx';
import {
  type CallKind,
  type Demo,
  type DemoArgs,
  DemoControl,
  DemoLegend,
  type Scene,
  demoBoundaries,
  useDemo,
} from '../harness.ts';

/**
 * The model option the harness runs this story under. No line of the script names Kai, so no model is ever asked;
 * `scripted` is what keeps a simulated call's client off EDGE.
 */
export const toDemoArgs = (call: CallKind): DemoArgs => ({ call, model: 'scripted' });

type PaneProps = PropsWithChildren<{ label?: string; testId: string; classNames?: string }>;

const Pane = ({ label, testId, classNames, children }: PaneProps) => (
  <div className={mx('flex min-h-0 min-w-0 flex-col', classNames)} data-testid={testId}>
    {label && (
      <div
        className='shrink-0 border-b border-separator px-3 py-1 text-xs font-medium text-description'
        data-testid={`${testId}.label`}
      >
        {label}
      </div>
    )}
    {children}
  </div>
);

/** An object's article as a plank shows it in the app, without the deck around it. */
const Article = ({ subject }: { subject: Obj.Unknown }) => {
  const attendableId = Obj.getURI(subject);
  // The article is an attention target, as a plank is in the app, so its toolbars enable when focused.
  const attention = useAttentionAttributes(attendableId);
  return (
    <Layout.Flex column grow classNames='min-h-0 min-w-0' {...attention}>
      <Surface.Surface type={AppSurface.Article} data={{ subject, attendableId }} limit={1} />
    </Layout.Flex>
  );
};

/** A span of the transcript the routine linked, and the object it named. */
type Link = { quote: string; object: Obj.Unknown };

/** The link the Annotate nouns routine made last, read from the annotations it appended to the transcript's feed. */
const useLatestLink = ({ space, feed }: Scene): Link | undefined => {
  const messages: Message.Message[] = useQuery(space.db, Query.select(Filter.type(Message.Message)).from(feed));
  return [...messages]
    .sort((left, right) => left.created.localeCompare(right.created))
    .flatMap((message) => message.blocks)
    .flatMap((block): Link[] => {
      const object = block._tag === 'annotation' ? block.reference?.target : undefined;
      return block._tag === 'annotation' && object ? [{ quote: block.quote, object }] : [];
    })
    .at(-1);
};

/** The object the transcript named last, and below it the runs of the routine that linked it. */
const RightPanel = ({ scene }: { scene: Scene }) => {
  const link = useLatestLink(scene);
  return (
    <div className='flex min-h-0 min-w-0 flex-col divide-y divide-separator'>
      {link && (
        <Pane
          label={`Linked last: “${link.quote}” is ${Obj.getLabel(link.object) ?? 'an object of the space'}`}
          testId='product-demo.artifact'
          classNames='flex-[3]'
        >
          <Article key={link.object.id} subject={link.object} />
        </Pane>
      )}
      <Pane label='Annotate nouns: the routine’s runs' testId='product-demo.trace' classNames='flex-[2]'>
        <div className='dx-grow'>
          <ProcessTracePanel space={scene.space} />
        </div>
      </Pane>
    </div>
  );
};

export type EntitiesPanelsProps = { demo: Demo; call: CallKind };

/**
 * The entity extraction story's screen: the meeting as Composer shows it on the left; on the right the object the
 * transcript named last, and the routine's runs. Kai's chat is absent, since nothing is asked of Kai.
 */
export const EntitiesPanels = ({ demo, call }: EntitiesPanelsProps) => {
  const args = toDemoArgs(call);
  const state = useDemo(demo, args);
  const { scene } = state;
  return (
    <div className='grid h-dvh w-dvw grid-rows-[minmax(0,1fr)_auto]' data-testid='product-demo.panels'>
      <div className='grid min-h-0 grid-cols-2 divide-x divide-separator'>
        {scene && (
          <>
            <Pane testId='product-demo.meeting'>
              <Article subject={scene.meeting} />
            </Pane>
            <RightPanel scene={scene} />
          </>
        )}
      </div>
      <div className='flex items-center justify-between gap-4 border-t border-separator bg-base-surface px-3 py-2'>
        <DemoControl state={state} />
        {/* The routine matches names and asks no model, so the story has no model boundary to show. */}
        <DemoLegend boundaries={demoBoundaries(demo, args).filter(({ name }) => name !== 'Model')} />
      </div>
    </div>
  );
};
