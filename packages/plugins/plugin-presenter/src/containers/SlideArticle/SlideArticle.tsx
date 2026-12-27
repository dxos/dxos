//
// Copyright 2023 DXOS.org
//

import React, { useMemo } from 'react';

import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import { Obj } from '@dxos/echo';
import { useObject } from '@dxos/echo-react';
import type * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';

import { EmbedAncestor, MarkdownSlide, Slide } from '#components';

export type SlideArticleProps = AppSurface.ObjectSectionProps<Markdown.Document>;

/** Unframed: `Slide.Frame` owns the scaled frame. */
export const SlideArticle = ({ subject: document }: SlideArticleProps) => {
  const [stored] = useObject(document.content, 'content');
  const content = useMemo(() => {
    const text = document.content.target;
    return stored && text ? MarkdownContent.readMarkdown(document, text) : undefined;
  }, [document, stored]);
  // Space-relative refs in the document resolve against the document's own database.
  const renderSurface = Slide.useSurfaceRenderer(Obj.getDatabase(document));
  if (!content) {
    return null;
  }

  // The document is an ancestor of its own embeds, so one that embeds itself renders a placeholder, not a loop.
  return (
    <EmbedAncestor id={document.id}>
      <MarkdownSlide content={content} renderSurface={renderSurface} />
    </EmbedAncestor>
  );
};

SlideArticle.displayName = 'SlideArticle';
