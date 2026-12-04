//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React from 'react';
import { expect, within } from 'storybook/test';

import { Filter } from '@dxos/echo';
import { useResolveRef } from '@dxos/echo-react';
import * as Markdown from '@dxos/plugin-markdown/Markdown';
import { useQuery } from '@dxos/react-client/echo';
import { useClientStory } from '@dxos/react-client/testing';
import { Loading } from '@dxos/react-ui/testing';

import { Slide } from '#components';

import {
  ATTENDED_ID,
  presentationStoryDecorators,
  presentationStoryParameters,
} from '../../testing/presenterStory.tsx';
import { WithSource } from '../../testing/SourceEditor.tsx';
import { SlideArticle } from './SlideArticle.tsx';

const TWO_COLS = [
  '---',
  'layout: two-cols',
  '---',
  '',
  '# Local-first',
  '',
  '- Data lives on the device',
  '- Sync is peer to peer',
  '',
  '::right::',
  '',
  '# Collaboration',
  '',
  '- Real-time editing',
  '- Works offline',
].join('\n');

const CODE = ['# Code', '', '```ts', 'const answer = 42;', '```'].join('\n');

/**
 * The document as the `slide` surface shows it, the article inside the scaled frame its host provides, beside its
 * markdown.
 */
const DefaultStory = () => {
  const { space } = useClientStory();
  const [document] = useQuery(space?.db, Filter.type(Markdown.Document));
  const text = useResolveRef(document?.content);
  if (!document) {
    return <Loading />;
  }

  return (
    <WithSource text={text}>
      <Slide.Frame inset>
        <SlideArticle role='slide' attendableId={ATTENDED_ID} subject={document} />
      </Slide.Frame>
    </WithSource>
  );
};

const withDocument = (name: string, content: string) =>
  presentationStoryDecorators({
    onCreateSpace: async ({ space }) => {
      space.db.add(Markdown.make({ name, content }));
      await space.db.flush({ indexes: true });
    },
  });

const meta = {
  title: 'plugins/plugin-presenter/containers/SlideArticle',
  render: DefaultStory,
  parameters: presentationStoryParameters,
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const LOAD_TIMEOUT = { timeout: 10_000 };

export const Default: Story = {
  decorators: withDocument('Two columns', TWO_COLS),
};

/** A document drawn as one slide, laid out by its frontmatter's `layout:`. */
export const LayoutTest: Story = {
  decorators: withDocument('Two columns', TWO_COLS),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'Collaboration' }, LOAD_TIMEOUT)).toBeVisible();
    await expect(canvasElement.querySelector('[data-layout="two-cols"] [data-slot="right"]')).not.toBeNull();
  },
};

/** Fenced code on a slide is a highlighted block. */
export const Code: Story = {
  decorators: withDocument('Code', CODE),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'Code' }, LOAD_TIMEOUT)).toBeVisible();
    await expect(canvasElement.querySelector('pre')).not.toBeNull();
  },
};
