//
// Copyright 2026 DXOS.org
//

import { type Meta, type StoryObj } from '@storybook/react-vite';
import React, { useMemo } from 'react';

import { withPluginManager } from '@dxos/app-framework/testing';
import { Obj } from '@dxos/echo';
import { withLayout, withTheme } from '@dxos/react-ui/testing';

import { translations } from '#translations';
import { Publication } from '#types';

import { PublicationArticle } from './PublicationArticle.tsx';

type StoryArgs = {
  pdf: string;
};

const DefaultStory = ({ pdf }: StoryArgs) => {
  const subject = useMemo(
    () => Obj.make(Publication.Publication, { title: 'Scalable molecular dynamics', year: 2006, citations: 4200, pdf }),
    [pdf],
  );
  return <PublicationArticle role='article' attendableId='story' subject={subject} />;
};

const meta = {
  title: 'plugins/plugin-openalex/containers/PublicationArticle',
  component: DefaultStory,
  decorators: [withTheme(), withLayout({ layout: 'fullscreen' }), withPluginManager()],
  parameters: {
    layout: 'fullscreen',
    translations,
  },
} satisfies Meta<typeof DefaultStory>;

export default meta;

type Story = StoryObj<typeof meta>;

/** The PDF is read here, so the button shows it in the article. */
export const Default: Story = {
  args: {
    pdf: `data:application/pdf;base64,${btoa('%PDF-1.4\n%%EOF\n')}`,
  },
};

/** No file answers at the address, so the button opens it at its publisher. */
export const Unreadable: Story = {
  args: {
    pdf: 'https://publisher.invalid/paper.pdf',
  },
};
