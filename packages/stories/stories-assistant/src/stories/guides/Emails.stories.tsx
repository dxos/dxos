//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as StoryGuide from '@dxos/storybook-testing/StoryGuide';

// plugin-illustrator's diagram DSL; each node's `ref` is the code it stands for.
const DIAGRAM = `diagram flow=down
group inbox "Inbox" left-of routine {
  node Mailbox "Mailbox" ref="packages/plugins/plugin-inbox/src/types/Mailbox.ts"
  node Assistant "Inbox assistant" ref="packages/plugins/plugin-script/src/skills/PipelineSkill.ts"
}
group routine "Routine" {
  node Trigger "New-mail trigger" ref="packages/core/compute/compute/src/types/Trigger.ts"
  node Routine "Routine" ref="packages/core/compute/compute/src/types/Routine.ts"
  node Script "Pipeline script" ref="packages/plugins/plugin-script/src/ScriptFunction.ts"
}
group stages "Stages" below routine compact {
  node Entities "Who sent it" ref="packages/core/compute/pipeline-support/src/Entities.ts"
  node Facts "Facts" right-of Entities ref="packages/core/compute/pipeline-support/src/Facts.ts"
  node Draft "Draft reply" right-of Facts ref="packages/core/compute/pipeline-support/src/Draft.ts"
  node Task "Task" right-of Draft ref="packages/core/compute/pipeline-support/src/Support.ts"
}
node Agent "Support agent" right-of Task ref="packages/stories/stories-assistant/src/stories/support/SupportAgent.stories.tsx"
edge Assistant -> Routine "writes and tests"
edge Mailbox -> Trigger "new mail"
edge Trigger -> Routine "fires"
edge Routine -> Script "runs"
edge Script -> Entities, Facts, Draft, Task bus
edge Task -> Agent "takes"
`;

const guide: StoryGuide.Guide = {
  title: 'Emails',
  intro:
    'In Composer, the DXOS app, an agent turns an inbox into a pipeline: a routine, a script that runs on new mail, works through each email in stages. A support agent then takes the tasks the pipeline files.',
  headline: {
    title: 'Turn an inbox into a pipeline',
    description:
      "Ask the inbox's assistant for a routine that files a follow-up for every question. Inspect each stage, switch the routine on for new mail, then add five more stages.",
    runs: { data: 'Composer', ai: 'Live AI' },
    videos: [
      {
        slug: '2026-12-09-routine-pipeline-stages',
        poster: 'plugin-script-routines-in-composer-ask-inspect-e/poster.jpg',
        seconds: 193,
        label: 'Watch in Composer',
      },
    ],
  },
  diagram: {
    source: DIAGRAM,
    caption:
      'New mail fires the routine, which runs the script the assistant wrote. The script runs each stage in turn, and the support agent takes the tasks it files.',
  },
  steps: [
    {
      title: 'Run stages without an agent',
      description:
        'Start with fixed stages and no AI. Each email becomes a card showing who sent it, the facts in it, a draft reply and any tasks.',
      story: { title: 'stories/stories-support/Support', variants: ['Default'] },
      runs: { data: 'Sample inbox', ai: 'No AI' },
      videos: [
        {
          slug: '2026-12-08-support-stages',
          poster: 'stories-support-support-pipeline-stages-to-pick-/poster.jpg',
          seconds: 32,
        },
      ],
    },
    {
      title: 'Ask the agent for a pipeline',
      description:
        'Ask in chat and the agent writes the script, wraps it in a routine and tests it on the mail so far, with counts for each stage.',
      story: { title: 'stories/stories-assistant/chat/Pipeline', variants: ['Default'] },
      runs: { data: 'Sample inbox', ai: 'Live AI' },
      videos: [
        {
          slug: '2026-12-07-pipeline-routines',
          poster: 'stories-assistant-pipelines-ask-test-change-depl/poster.jpg',
          seconds: 65,
        },
      ],
    },
    {
      title: 'Grow it a stage at a time',
      description:
        'The agent adds ready-made stages one by one: who sent each email, then its facts, then a task per request. Each test reads only new mail.',
      story: { title: 'stories/stories-assistant/chat/SupportPipeline', variants: ['Default'] },
      runs: { data: 'Sample inbox', ai: 'Live AI' },
      videos: [
        {
          slug: '2026-12-08-support-pipeline-agent',
          poster: 'stories-assistant-grow-a-support-pipeline-a-stag/poster.jpg',
          seconds: 64,
        },
      ],
    },
    {
      title: 'Hand the tasks to a support agent',
      description:
        'A support agent takes the tasks the pipeline filed. It keeps account requests for a person and has helper agents write the missing document and cited replies.',
      story: { title: 'stories/stories-assistant/support/SupportAgent', variants: ['Scripted'] },
      runs: { data: 'Sample inbox', ai: 'Recorded AI' },
      videos: [
        {
          slug: '2026-11-27-support-agent',
          poster: 'stories-assistant-a-support-agent-picks-up-the-i/poster.jpg',
          seconds: 59,
        },
      ],
    },
  ],
};

const meta = {
  title: 'guides/Emails',
  component: StoryGuide.Root,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', scroll: true })],
  args: { guide },
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof StoryGuide.Root>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Emails: Story = {};
