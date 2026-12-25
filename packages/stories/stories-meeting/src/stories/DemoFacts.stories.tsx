//
// Copyright 2026 DXOS.org
//

/**
 * The product demo distilled to fact extraction: as each line of a call is transcribed, the Annotate nouns routine
 * extracts RDF facts (subject, predicate, object) from it into the space's memory, as the Discord crawl does.
 *
 * Left, the meeting as Composer shows it. Right, the facts in the space's memory, read from the store as it is written.
 *
 * Faked, each at its boundary and each switched by a story arg (`product-demo/README.md`): the call (`simulated`: the
 * scripted lines arrive as the call's transcription, with no sound, since this story has no tracks) and the model
 * (`scripted`: `makeExtractor` answers the extraction request with the JSON a model returns). Real: the routine and its
 * `facts` stage, pipeline-rdf's `indexFactsBatch`, the space's memory (the client services' own `MemoryService`), and
 * the annotations the routine writes.
 */

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as BrainPlugin from '@dxos/plugin-brain/BrainPlugin';

import { makeExtractor } from './product-demo/facts/extractor.ts';
import { factsCell } from './product-demo/facts/FactsPanel.tsx';
import { LINES, SCRIPT } from './product-demo/facts/script.ts';
import { TEMPLATE_ID, makeTemplate } from './product-demo/facts/seed.ts';
import {
  type Boundary,
  DEFAULT_ARGS,
  type DemoArgs,
  DemoPanels,
  type Scene,
  defineDemo,
  demoArgTypes,
  demoDecorators,
} from './product-demo/harness.ts';

// The store is the one the client services host keeps beside the space, which is what the app uses: not a fake.
const MEMORY: Boundary = { name: 'Memory', kind: 'client services', fake: false };

const demo = defineDemo({
  name: 'facts',
  script: SCRIPT,
  // Nobody asks Kai for anything; the scripted model only answers the routine's extraction requests.
  jobs: [],
  responders: [makeExtractor((text) => LINES.find((line) => line.text === text)?.facts ?? [])],
  skills: [],
  // Gives the routine the space's memory.
  plugins: () => [BrainPlugin.make()],
  templateId: TEMPLATE_ID,
  template: makeTemplate,
  services: () => [MEMORY],
});

const useCells = (scene: Scene) => [factsCell(scene)];

const DefaultStory = (args: DemoArgs) => <DemoPanels demo={demo} useCells={useCells} {...args} />;

const meta = {
  title: 'stories/stories-meeting/demos/Facts',
  render: DefaultStory,
  decorators: demoDecorators(demo),
  args: DEFAULT_ARGS,
  argTypes: demoArgTypes,
  parameters: {
    layout: 'fullscreen',
  },
  // The call takes half a minute of real time, so it is for watching rather than for the test runner.
  tags: ['!test'],
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {
  name: 'Facts',
};
