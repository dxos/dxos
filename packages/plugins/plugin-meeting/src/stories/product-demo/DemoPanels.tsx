//
// Copyright 2026 DXOS.org
//

import React, { type ReactNode } from 'react';

import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Filter, Obj } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import { useAttentionAttributes } from '@dxos/react-ui-attention';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import { mx } from '@dxos/ui-theme';

import { type Scene } from './call.ts';
import { type Boundary, type Demo, type DemoArgs, demoBoundaries } from './demo.ts';
import { AGENT_NAME, MEETING_NAME } from './script.ts';
import { type DemoState, useDemo } from './use-demo.ts';

/** The control every demo story plays its call from; autocue flows find it and read its status by these ids. */
export const DemoControl = ({ state: { status, speaking, play }, classNames }: DemoControlProps) => (
  <div className={mx('flex items-center gap-3', classNames)} data-testid='product-demo.control' data-status={status}>
    <Button.Root
      variant='primary'
      icon='ph--play--fill'
      label='Play the call'
      disabled={status !== 'ready'}
      data-testid='product-demo.play'
      onClick={play}
    />
    <span className='text-sm text-description'>
      {status === 'seeding' && 'Setting up Alien Labs…'}
      {status === 'ready' && MEETING_NAME}
      {status === 'playing' && speaking}
      {status === 'done' && 'The call has ended.'}
      {status === 'failed' && 'The demo failed; see the console.'}
    </span>
  </div>
);

export type DemoControlProps = { state: DemoState; classNames?: string };

/** What stands behind each boundary of the story, so the split between fake and real is on screen. */
export const DemoLegend = ({ boundaries, classNames }: DemoLegendProps) => (
  <ul className={mx('flex items-center gap-3 text-xs text-description', classNames)} data-testid='product-demo.legend'>
    {boundaries.map(({ name, kind, fake }) => (
      <li key={name} className='flex items-center gap-1' data-boundary={name} data-kind={kind} data-fake={fake}>
        <span>{name}:</span>
        <span className={fake ? 'text-warning-text' : 'text-success-text'}>{kind}</span>
        <span>({fake ? 'fake' : 'real'})</span>
      </li>
    ))}
  </ul>
);

export type DemoLegendProps = { boundaries: readonly Boundary[]; classNames?: string };

type PaneProps = {
  /** Names what the pane shows; absent for the meeting, which names itself. */
  label?: string;
  subject: Obj.Unknown;
  testId: string;
  classNames?: string;
};

/** An object's article as a plank shows it in the app, without the deck around it. */
const Pane = ({ label, subject, testId, classNames }: PaneProps) => {
  const attendableId = Obj.getURI(subject);
  // The article is an attention target, as a plank is in the app, so its toolbars enable when focused.
  const attention = useAttentionAttributes(attendableId);
  return (
    <div className={mx('flex min-h-0 min-w-0 flex-col', classNames)} data-testid={testId}>
      {label && (
        <div
          className='shrink-0 border-b border-separator px-3 py-1 text-xs font-medium text-description'
          data-testid={`${testId}.label`}
        >
          {label}
        </div>
      )}
      <Layout.Flex column grow classNames='min-h-0 min-w-0' {...attention}>
        <Surface.Surface type={AppSurface.Article} data={{ subject, attendableId }} limit={1} />
      </Layout.Flex>
    </div>
  );
};

/** The object a story is about, found in the space once the story's work has made it. */
export type DemoArtifact = {
  /** The right panel's header while the object shows. */
  readonly label: string;
  readonly filter: Filter.Any;
  /** Picks the object among the filter's matches; the first when absent. */
  readonly select?: (objects: readonly Obj.Unknown[]) => Obj.Unknown | undefined;
};

type RightPanelProps = { scene: Scene; artifact?: DemoArtifact; chat: boolean };

/** Kai's chat, and above it the story's artifact from the moment it exists. */
const RightPanel = ({ scene: { space, session }, artifact, chat }: RightPanelProps) => {
  const matches: Obj.Unknown[] = useQuery(artifact ? space.db : undefined, artifact?.filter ?? NOTHING);
  const made = artifact && (artifact.select ? artifact.select(matches) : matches.at(0));
  return (
    <div className='flex min-h-0 min-w-0 flex-col divide-y divide-separator'>
      {artifact && made && (
        <Pane label={artifact.label} subject={made} testId='product-demo.artifact' classNames='flex-[3]' />
      )}
      {(chat || !made) && (
        <Pane label={`${AGENT_NAME}: agent chat`} subject={session} testId='product-demo.chat' classNames='flex-[2]' />
      )}
    </div>
  );
};

/** A query that is never run: the hook needs one while the story has no artifact to look for. */
const NOTHING: Filter.Any = Filter.nothing();

export type DemoPanelsProps = DemoArgs & {
  demo: Demo;
  /** What the right panel shows once it exists; Kai's chat alone until then, or when the story names none. */
  artifact?: DemoArtifact;
  /** Whether Kai's chat stays below the artifact once that shows; it does by default. */
  chat?: boolean;
  /** The right panel itself, for a story about something that has no article (a store's contents); replaces both. */
  panel?: (scene: Scene) => ReactNode;
};

/**
 * A narrow demo story's whole screen: the meeting as Composer shows it on the left, and on the right Kai's chat or the
 * object the story is about. Below them, the Play control and the legend of what is faked at which boundary.
 */
export const DemoPanels = ({ demo, call, model, artifact, chat = true, panel }: DemoPanelsProps) => {
  const state = useDemo(demo, { call, model });
  const { scene } = state;
  return (
    <div className='grid h-dvh w-dvw grid-rows-[minmax(0,1fr)_auto]' data-testid='product-demo.panels'>
      <div className='grid min-h-0 grid-cols-2 divide-x divide-separator'>
        {scene && (
          <>
            <Pane subject={scene.meeting} testId='product-demo.meeting' />
            {panel ? panel(scene) : <RightPanel scene={scene} artifact={artifact} chat={chat} />}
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
