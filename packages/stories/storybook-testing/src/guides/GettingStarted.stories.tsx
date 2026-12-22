//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';

import * as Card from '@dxos/react-ui/Card';
import * as Icon from '@dxos/react-ui/Icon';
import * as Layout from '@dxos/react-ui/Layout';
import * as Tag from '@dxos/react-ui/Tag';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import * as StoryGuide from '../StoryGuide.tsx';

/** A guide to open from this page. The guides live in their stories' packages, so this page names them by title. */
type GuideLink = {
  name: string;
  title: string;
  variant: string;
  summary: string;
  /** What the card counts, e.g. `4 stories`. */
  extent: string;
  /** The guide's headline video, whose poster heads the card. */
  video?: StoryGuide.Video;
  icon?: string;
};

const GUIDES: readonly GuideLink[] = [
  {
    name: 'Emails',
    title: 'guides/Emails',
    variant: 'Emails',
    summary:
      'An agent turns an inbox into a pipeline that works through each email in stages, and a support agent takes the tasks it files.',
    extent: '4 stories',
    video: {
      slug: '2026-12-09-routine-pipeline-stages',
      poster: 'plugin-script-routines-in-composer-ask-inspect-e/poster.jpg',
      seconds: 193,
    },
  },
  {
    name: 'Discord',
    title: 'guides/Discord',
    variant: 'Discord',
    summary:
      "Kai answers mentions in a Discord thread, makes projects in a Composer space, and back-indexes a server's history into the space's memory.",
    extent: '3 stories',
    video: {
      slug: '2026-12-08-kai-discord-project-take-9',
      poster: 'plugin-agent-kai-on-discord-a-project/poster.jpg',
      seconds: 120,
    },
  },
  {
    name: 'Meetings',
    title: 'guides/Meetings',
    variant: 'Meetings',
    summary:
      'Kai joins a call, links the people and companies the transcript names, and does the work it is asked for while the call goes on.',
    extent: '5 stories',
    video: {
      slug: '2026-12-11-meeting-product-demo',
      poster: 'plugin-meeting-kai-on-a-revenue-call/poster.jpg',
      seconds: 107,
    },
  },
  {
    name: 'Running locally',
    title: StoryGuide.RUNNING_LOCALLY.title,
    variant: StoryGuide.RUNNING_LOCALLY.variant,
    summary:
      'Most stories run right here. This sets up the few that need your machine: a local EDGE, a Discord app or a fact server.',
    extent: '4 setups',
    icon: 'ph--terminal-window--regular',
  },
];

const openGuide = (guide: GuideLink) => window.open(StoryGuide.storyHref(guide.title, guide.variant), '_top');

const GuideCard = ({ guide, index }: { guide: GuideLink; index: number }) => {
  const poster = StoryGuide.posterUrl(guide.video);
  return (
    <Card.Root classNames='h-full'>
      {poster ? (
        <Card.Poster
          src={poster}
          alt={`Open the ${guide.name} guide`}
          aspectRatio='16 / 10'
          onClick={() => openGuide(guide)}
        />
      ) : (
        <Card.Poster classNames='bg-group-surface'>
          <Layout.Flex center classNames='aspect-[16/10]'>
            <Icon.Icon icon={guide.icon ?? 'ph--book-open--regular'} classNames='size-10 text-fg-subtle' aria-hidden />
          </Layout.Flex>
        </Card.Poster>
      )}
      <Card.Header>
        <Layout.Flex column gap='xs' classNames='min-w-0'>
          <StoryGuide.Eyebrow>{guide.video ? String(index + 1).padStart(2, '0') : 'Setup'}</StoryGuide.Eyebrow>
          <Card.Title>{guide.name}</Card.Title>
        </Layout.Flex>
      </Card.Header>
      <Card.Body>
        <Card.Description>{guide.summary}</Card.Description>
      </Card.Body>
      <Card.Footer justify='between' classNames='mt-auto'>
        <StoryGuide.StoryLink title={guide.title} variant={guide.variant}>
          Open guide
        </StoryGuide.StoryLink>
        <Tag.Tag variant='outline' classNames='font-mono'>
          {guide.extent}
        </Tag.Tag>
      </Card.Footer>
    </Card.Root>
  );
};

const GettingStartedPage = () => (
  <StoryGuide.Page>
    <StoryGuide.Hero
      eyebrow='Guides'
      title='Getting started'
      lead='This Storybook has a story for nearly every component and flow in DXOS. Three guides pick out the ones that show what its agents do, in the order to watch and open them.'
    />

    <StoryGuide.Section eyebrow='Tours' title='Pick a tour' blurb='Each is self-contained; read them in any order.'>
      <Layout.Grid gap='md' classNames='grid-cols-[repeat(auto-fill,minmax(17rem,1fr))]'>
        {GUIDES.map((guide, index) => (
          <GuideCard key={guide.title} guide={guide} index={index} />
        ))}
      </Layout.Grid>
    </StoryGuide.Section>
  </StoryGuide.Page>
);

const meta = {
  // Storybook indexes the title statically.
  title: 'guides/Getting started',
  component: GettingStartedPage,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen', scroll: true })],
  parameters: { controls: { disable: true } },
} satisfies Meta<typeof GettingStartedPage>;

export default meta;

type Story = StoryObj<typeof meta>;

export const GettingStarted: Story = {
  name: 'Getting started',
};
