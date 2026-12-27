//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Button from '@dxos/react-ui/Button';
import * as Card from '@dxos/react-ui/Card';
import * as Layout from '@dxos/react-ui/Layout';
import { withLayout, withTheme } from '@dxos/react-ui/testing';
import * as Typography from '@dxos/react-ui/Typography';

import * as StoryGuide from '../StoryGuide.tsx';

type Command = {
  label: string;
  text: string;
};

type Setup = {
  eyebrow: string;
  title: string;
  description: string;
  commands?: readonly Command[];
  link?: { label: string; path: string };
};

const SETUPS: readonly Setup[] = [
  {
    eyebrow: 'Storybook',
    title: 'Start Storybook',
    description:
      'From a dxos checkout, serve every story on localhost:9009, or start faster by serving only the stories one guide uses.',
    commands: [
      { label: 'Every story', text: 'moon run storybook-react:serve' },
      {
        label: 'Emails guide',
        text: 'DX_STORIES=stories/storybook-testing,stories/stories-assistant,stories/stories-support moon run storybook-react:serve',
      },
      {
        label: 'Discord guide',
        text: 'DX_STORIES=stories/storybook-testing,stories/stories-agent,stories/stories-assistant moon run storybook-react:serve',
      },
      {
        label: 'Meetings guide',
        text: 'DX_STORIES=stories/storybook-testing,stories/stories-meeting,plugins/plugin-meeting moon run storybook-react:serve',
      },
    ],
  },
  {
    eyebrow: 'Discord',
    title: 'A local EDGE and a Discord app',
    description:
      'The Setup variants of the Discord stories talk to EDGE, the DXOS cloud service, on your machine, and to a Discord app you administer. Run them in Chrome.',
    link: { label: "plugin-agent's SETUP.md", path: 'packages/plugins/plugin-agent/docs/SETUP.md' },
  },
  {
    eyebrow: 'Memory',
    title: 'A fact server',
    description:
      'Findings from memory reads facts that a back-index of Discord channels wrote to facts.db. Crawl once, then run the server and Storybook in two terminals.',
    commands: [
      {
        label: 'Back-index channels into facts.db',
        text: 'DISCORD_TOKEN=<bot token> DISCORD_CRAWL_CHANNELS=<channel id>,… moon run plugin-discord:crawl-demo',
      },
      { label: 'Terminal 1', text: 'DISCORD_FACT_SERVER_PORT=7701 moon run plugin-discord:fact-server' },
      { label: 'Terminal 2', text: 'VITE_FACT_SERVER_URL=http://127.0.0.1:7701 moon run storybook-react:serve' },
    ],
  },
  {
    eyebrow: 'Videos',
    title: 'Record a demo again',
    description:
      "Each video's page on dx.pub ends with the prompt that recorded it. Give that prompt to an agent that has the autocue skill.",
    link: { label: 'The autocue skill', path: '.agents/skills/autocue/SKILL.md' },
  },
];

const CommandRow = ({ command }: { command: Command }) => (
  <Card.Section title={command.label}>
    <Layout.Flex align='center' gap='sm' classNames='ps-3 rounded-sm bg-group-surface'>
      <Typography.Text mono classNames='grow text-sm whitespace-pre overflow-x-auto'>
        {command.text}
      </Typography.Text>
      <Button.Root
        variant='ghost'
        icon='ph--copy--regular'
        label={`Copy: ${command.label}`}
        iconOnly
        onClick={() => void navigator.clipboard.writeText(command.text)}
      />
    </Layout.Flex>
  </Card.Section>
);

const RunningLocallyPage = () => (
  <StoryGuide.Page>
    <StoryGuide.Hero
      eyebrow={`Guide · ${SETUPS.length} setups`}
      title='Running locally'
      lead='The published Storybook runs every story that fakes its services or uses the hosted EDGE. The few that need your machine are marked in each guide; this page sets them up.'
    />
    {SETUPS.map((setup) => (
      <StoryGuide.Section key={setup.title} eyebrow={setup.eyebrow} title={setup.title}>
        <Card.Root>
          <Card.Body>
            <Card.Description>{setup.description}</Card.Description>
          </Card.Body>
          {setup.commands?.map((command) => (
            <CommandRow key={command.text} command={command} />
          ))}
          {setup.link && <Card.Link label={setup.link.label} href={`${StoryGuide.GITHUB}${setup.link.path}`} />}
        </Card.Root>
      </StoryGuide.Section>
    ))}
  </StoryGuide.Page>
);

const meta = {
  // Storybook indexes the title statically; `StoryGuide.RUNNING_LOCALLY` names the same story.
  title: 'guides/Running locally',
  component: RunningLocallyPage,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', scroll: true })],
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof RunningLocallyPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const RunningLocally: Story = {
  name: 'Running locally',
};
