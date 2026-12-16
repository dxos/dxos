//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';

import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as StoryGuide from '@dxos/storybook-testing/StoryGuide';

// plugin-illustrator's diagram DSL; each node's `ref` is the code it stands for.
const DIAGRAM = `diagram flow=down
group call "Call" {
  node Speakers "Scripted speakers" ref="packages/plugins/plugin-calls/src/calls/call-simulation.ts"
  node Call "Call" ref="packages/plugins/plugin-calls/src/calls/call-manager.ts"
}
group meeting "Meeting" {
  node Process "Participant" ref="packages/plugins/plugin-meeting/src/process/MeetingParticipantProcess.ts"
  node Transcript "Transcript" ref="packages/plugins/plugin-meeting/src/types/Meeting.ts"
  node Annotate "Annotate nouns" ref="packages/stories/stories-meeting/src/stories/entity-extraction/annotate-nouns.script.ts"
  node Reply "Reply" ref="packages/plugins/plugin-meeting/src/operations/reply.ts"
}
group agent "Kai" {
  node Session "Agent session" ref="packages/plugins/plugin-agent/src/types/AgentSession.ts"
}
edge Speakers -> Call "tracks"
edge Call -> Process "transcribed lines"
edge Process -> Transcript "appends"
edge Transcript -> Annotate "each line"
edge Annotate -> Transcript "links"
edge Process -> Session "names Kai"
edge Session -> Reply "answer"
edge Reply -> Transcript
`;

const guide: StoryGuide.Guide = {
  title: 'Meetings',
  intro:
    "Kai, the DXOS agent, joins a call in Composer, listens, and does the work it's asked for. Each demo shows the meeting, a call simulator with a row per speaker, and Kai's output.",
  headline: {
    title: 'Watch Kai on a revenue call',
    description:
      'Astrid and Kofi talk, and the transcript links who and what they name. Asked for a third-quarter sales report, Kai builds a sheet and chart from Stripe receipts.',
    story: { title: 'stories/stories-meeting/ProductDemo', variants: ['Default'] },
    runs: { data: 'Faked call', ai: 'Recorded AI' },
    videos: [
      {
        slug: '2026-12-11-meeting-product-demo',
        poster: 'plugin-meeting-kai-on-a-revenue-call/poster.jpg',
        seconds: 107,
      },
    ],
  },
  diagram: {
    source: DIAGRAM,
    caption:
      "Kai's listener adds each line of the call to the transcript. A routine links the names in it, and Kai posts its answers back into the transcript.",
  },
  steps: [
    {
      title: 'Turn a calendar event into a call',
      description:
        'An event in the team calendar, the meeting made from it, and the meeting beside its call. The video follows a four-person call in Composer.',
      story: { title: 'stories/stories-meeting/CalendarToCall', variants: ['Default'] },
      runs: { data: 'Sample calendar', ai: 'No AI' },
      videos: [
        {
          slug: '2026-12-09-from-a-calendar-event-to-a-four-person-call',
          poster: 'plugin-meeting-from-a-calendar-event-to-a-four-p/poster.jpg',
          seconds: 80,
        },
      ],
    },
    {
      title: 'Transcribe a live call',
      description:
        "Join the meeting's call and start transcription from its menu; the words land in the Transcript tab. Allow the microphone, or play an audio file instead.",
      story: { title: 'plugins/plugin-meeting/stories/Meeting', variants: ['Default', 'AudioFile'] },
      runs: { data: 'Real call', ai: 'No AI' },
      videos: [
        {
          slug: '2026-11-10-live-transcription',
          poster: 'plugin-meeting-transcribe-a-live-call-into-its-m/poster.jpg',
          seconds: 50,
        },
      ],
    },
    {
      title: 'Link what the transcript names',
      description:
        'As people talk, each person and company they name becomes a link to its object in the space, so the transcript reads as an index.',
      story: { title: 'stories/stories-meeting/demos/Entities', variants: ['Default'] },
      runs: { data: 'Faked call', ai: 'No AI' },
      icon: 'ph--link--regular',
    },
    {
      title: 'Turn action items into tasks',
      description:
        'When people on the call agree to do something, Kai adds it to the project as a task while the conversation carries on.',
      story: { title: 'stories/stories-meeting/demos/Tasks', variants: ['Projects'] },
      runs: { data: 'Faked call', ai: 'Recorded AI' },
      icon: 'ph--check-square--regular',
    },
    {
      title: 'Ask Kai for a diagram',
      description:
        'Kofi asks Kai for a diagram from Composer down to the DXOS cloud services, and Kai draws it in the space while the call goes on.',
      story: { title: 'stories/stories-meeting/demos/Diagram', variants: ['Default'] },
      runs: { data: 'Faked call', ai: 'Recorded AI' },
      videos: [
        {
          slug: '2026-12-11-meeting-diagram',
          poster: 'plugin-meeting-kai-draws-an-architecture-diagram/poster.jpg',
          seconds: 59,
        },
      ],
    },
    {
      title: 'One agent on email, Discord and a call',
      description:
        'Kai answers a customer email, a Discord question and a question on a call, each from a document of the DXOS Support space. Discord is simulated in the page.',
      story: { title: 'stories/stories-meeting/demos/Support', variants: ['Default'] },
      runs: { data: 'Faked call', ai: 'Recorded AI' },
      videos: [
        {
          slug: '2026-12-16-support-agent',
          poster: 'stories-meeting-kai-answers-on-email-discord-and/poster.jpg',
          seconds: 92,
        },
      ],
    },
  ],
};

const meta = {
  title: 'guides/Meetings',
  component: StoryGuide.Root,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', scroll: true })],
  args: { guide },
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof StoryGuide.Root>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Meetings: Story = {};
