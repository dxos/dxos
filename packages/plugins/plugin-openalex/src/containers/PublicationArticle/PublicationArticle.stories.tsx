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
    () =>
      Obj.make(Publication.Publication, {
        title: 'Scalable molecular dynamics',
        year: 2006,
        citations: 4200,
        pdf,
        abstract:
          'Many proteins can be partially or completely disordered under physiological conditions. Molecular dynamics simulations could in principle provide a description of the structural and dynamic properties of these states.',
      }),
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

/** A PDF of one empty page, with the table of offsets a reader needs. */
const makePdf = (): string => {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
  ];
  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const table = offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  return `${body}xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${table}trailer\n<< /Size ${
    objects.length + 1
  } /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`;
};

/** The PDF is read here, so the button shows it in the article. */
export const Default: Story = {
  args: {
    pdf: `data:application/pdf;base64,${btoa(makePdf())}`,
  },
};

/** No file answers at the address, so the button opens it at its publisher. */
export const Unreadable: Story = {
  args: {
    pdf: 'https://publisher.invalid/paper.pdf',
  },
};
