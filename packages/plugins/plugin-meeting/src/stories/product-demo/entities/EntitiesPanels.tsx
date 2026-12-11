//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Filter, Obj, Query } from '@dxos/echo';
import { useQuery } from '@dxos/echo-react';
import * as Panel from '@dxos/react-ui/Panel';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import type * as ModuleContainer from '@dxos/storybook-testing/ModuleContainer';
import { Message } from '@dxos/types';

import { ProcessTracePanel } from '../../ProcessTracePanel.tsx';
import {
  type Boundary,
  type CallKind,
  type Demo,
  type DemoArgs,
  DemoCell,
  type DemoCellSpec,
  DemoPanels,
  type Scene,
  artifactCell,
  demoBoundaries,
  storyCell,
  useDemoScene,
} from '../harness.ts';

/**
 * The model option the harness runs this story under. No line of the script names Kai, so no model is ever asked;
 * `scripted` is what keeps a simulated call's client off EDGE.
 */
export const toDemoArgs = (call: CallKind): DemoArgs => ({ call, model: 'scripted' });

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

/** The routine's runs, under the one line on screen that says which span of the transcript was linked to which object. */
const TraceCell = ({ space }: ModuleContainer.ResolvedCellProps) => {
  const link = useLatestLink(useDemoScene());
  return (
    <DemoCell testId='product-demo.trace'>
      <Panel.Root>
        <Panel.Header>
          <Toolbar.Root>
            <Toolbar.Text data-testid='product-demo.artifact.label'>
              {link
                ? `Linked last: “${link.quote}” is ${Obj.getLabel(link.object) ?? 'an object of the space'}`
                : 'Nothing linked yet. Play the call.'}
            </Toolbar.Text>
          </Toolbar.Root>
        </Panel.Header>
        <Panel.Body>
          <ProcessTracePanel space={space} />
        </Panel.Body>
      </Panel.Root>
    </DemoCell>
  );
};

/** The object the transcript named last, and below it the runs of the routine that linked it. */
const useCells = (scene: Scene): DemoCellSpec[] => {
  const link = useLatestLink(scene);
  return [...(link ? [artifactCell(link.object)] : []), storyCell(scene, `${scene.space.id}#trace`, TraceCell)];
};

/** The routine matches names and asks no model, so the story has no model boundary to show. */
const boundaries = (demo: Demo, call: CallKind): readonly Boundary[] =>
  demoBoundaries(demo, toDemoArgs(call)).filter(({ name }) => name !== 'Model');

export type EntitiesPanelsProps = { demo: Demo; call: CallKind };

/**
 * The entity extraction story's screen: the demo grid, with on the right the object the transcript named last and the
 * routine's runs. Kai's chat is absent, since nothing is asked of Kai.
 */
export const EntitiesPanels = ({ demo, call }: EntitiesPanelsProps) => (
  <DemoPanels demo={demo} {...toDemoArgs(call)} boundaries={boundaries(demo, call)} useCells={useCells} />
);
