//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as StoryGuide from '@dxos/storybook-testing/StoryGuide';

// plugin-illustrator's diagram DSL; each node's `ref` is the code it stands for.
const DIAGRAM = `diagram flow=right aspect=16:9
group discord "Discord" {
  node Channel "Channel" ref="packages/plugins/plugin-discord/src/types/DiscordChannel.ts"
  node Bot "Kai bot on EDGE" ref="packages/plugins/plugin-discord/src/services/edge-discord-bot.ts"
}
group space "Composer space" {
  node Session "Agent session" ref="packages/plugins/plugin-agent/src/types/AgentSession.ts"
  node Project "Project and tasks" ref="packages/plugins/plugin-projects/src/types/ProjectOperation.ts"
  node Memory "Space memory" ref="packages/plugins/plugin-discord/src/services/space-memory-fact-store.ts"
}
group index "Back-index" {
  node Crawl "Crawl channels" ref="packages/plugins/plugin-discord/src/operations/crawl.ts"
}
edge Channel -> Bot "mention"
edge Bot -> Session "hand-off"
edge Session -> Bot "reply"
edge Session -> Project "creates"
edge Crawl -> Channel "reads"
edge Crawl -> Memory "facts"
edge Memory -> Session "read by"
`;

const guide: StoryGuide.Guide = {
  title: 'Discord',
  intro:
    "Kai, the DXOS agent, runs as a Discord bot. Mention it in a channel and it answers in a thread, and what it makes lands in a Composer space. It also back-indexes a server's past conversations into the space's memory.",
  headline: {
    title: 'Ask Kai for a project on Discord',
    description:
      'Someone mentions Kai in a DXOS channel. Kai brainstorms an offsite in a thread, turns the plan into a project of tasks, adds three more on request, and links it.',
    runs: { data: 'Real Discord', ai: 'Live AI' },
    videos: [
      {
        slug: '2026-12-08-kai-discord-project-take-9',
        poster: 'plugin-agent-kai-on-discord-a-project/poster.jpg',
        seconds: 120,
      },
    ],
  },
  diagram: {
    source: DIAGRAM,
    caption:
      'A mention reaches the Kai bot, which hands it to an agent session in the space. The back-index reads the same channels into the memory the session draws on.',
  },
  steps: [
    {
      title: 'Connect Kai to a channel',
      description:
        'Connect Discord, install the bot in a server, route a channel to Kai and start it. Scripted fakes Discord and EDGE; Setup uses real ones.',
      story: { title: 'stories/stories-agent/DiscordAgent', variants: ['Scripted', 'Setup'] },
      runs: { data: 'Faked Discord', ai: 'No AI' },
      needs: 'a local EDGE for Setup',
      icon: 'ph--plugs-connected--regular',
    },
    {
      title: 'Back-index a server',
      description:
        "A timer reads each channel, remembers where it stopped, and adds the facts it finds to the space's memory. The video runs it in Composer over six DXOS channels.",
      story: { title: 'stories/stories-agent/DiscordPipeline', variants: ['Scripted', 'Setup'] },
      runs: { data: 'Faked Discord', ai: 'No AI' },
      needs: 'a local EDGE for Setup',
      videos: [
        {
          slug: '2026-11-19-discord-dxos-back-index',
          poster: 'composer-app-back-index-the-dxos-discord/poster.jpg',
          seconds: 89,
        },
      ],
    },
    {
      title: 'Report findings from memory',
      description:
        'An agent reads the facts the back-index collected, picks five worth reporting, and makes sheets with charts, a slide deck and a summary.',
      story: { title: 'stories/stories-assistant/chat/Artifacts', variants: ['FromMemory'] },
      runs: { data: 'Fact server', ai: 'Live AI' },
      needs: 'a fact server',
      videos: [
        {
          slug: '2026-11-16-findings-from-memory',
          poster: 'stories-assistant-findings-from-memory/poster.jpg',
          seconds: 112,
        },
      ],
    },
  ],
};

const meta = {
  title: 'guides/Discord',
  component: StoryGuide.Root,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', scroll: true })],
  args: { guide },
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof StoryGuide.Root>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Discord: Story = {};
