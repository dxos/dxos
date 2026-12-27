//
// Copyright 2026 DXOS.org
//

/**
 * The product demo distilled to one piece of work: on a call about the DXOS architecture, Kofi asks Kai for one
 * diagram from Composer down to EDGE, and Kai draws it with the illustrator's diagram tools.
 *
 * Left, the meeting as Composer shows it. Right, Kai's chat, and above it the drawing from the moment Kai creates it.
 * The space is the DXOS Architecture sample space, so the two drawings Kai reads first are seeded ones.
 *
 * Faked, each at its boundary and each switched by a story arg (`product-demo/README.md`): the call (`simulated`: the
 * scripted lines arrive as the call's transcription, with no sound, since this story has no tracks) and the model
 * (`scripted`: `diagramJob`). Real: the participant process, the hand-off to Kai's session, the drawing skill's tools
 * (read, create, draw), the layout engine behind them, and everything they write.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import { Filter } from '@dxos/echo';
import * as CanvasPlugin from '@dxos/plugin-canvas/CanvasPlugin';
import * as Drawing from '@dxos/plugin-illustrator/Drawing';
import * as IllustratorPlugin from '@dxos/plugin-illustrator/IllustratorPlugin';
import * as SheetPlugin from '@dxos/plugin-sheet/SheetPlugin';

import { diagramJob } from './product-demo/diagram/jobs.ts';
import { DIAGRAM, SCRIPT } from './product-demo/diagram/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/diagram/seed.ts';
import {
  DEFAULT_ARGS,
  type DemoArgs,
  type DemoArtifact,
  DemoPanels,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';

const demo = defineDemo({
  name: 'diagram',
  script: SCRIPT,
  jobs: [diagramJob],
  skills: [Drawing.SKILL_KEY],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  // The drawing skill and its operations, the canvas the seeded drawings open as, and the seeded sheets' type.
  plugins: () => [IllustratorPlugin.make(), CanvasPlugin.make(), SheetPlugin.make()],
});

const DIAGRAM_ARTIFACT: DemoArtifact = {
  label: `Drawing: ${DIAGRAM.name}`,
  filter: Filter.type(Drawing.Drawing),
  // By age rather than by name, which the real model chooses: ids sort by creation, and the space is seeded first.
  select: (drawings, { session }) => drawings.find(({ id }) => id > session.id),
};

const DefaultStory = (args: DemoArgs) => <DemoPanels demo={demo} artifact={DIAGRAM_ARTIFACT} {...args} />;

const meta = {
  title: 'stories/stories-meeting/demos/Diagram',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes a minute of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Diagram',
};
