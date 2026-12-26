//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import { Database, Obj } from '@dxos/echo';
import { type TextBlock, documentBlocks, outlineBlocks } from '@dxos/pipeline-conversation';
import * as Markdown from '@dxos/plugin-document/Markdown';
import * as MarkdownContent from '@dxos/plugin-document/MarkdownContent';
import { type Text } from '@dxos/schema';
import { Outline } from '@dxos/types';

/** An object whose text can be read for facts. */
export type Article = Markdown.Document | Outline.Outline;

export const isArticle = (value: unknown): value is Article =>
  Obj.instanceOf(Markdown.Document, value) || Obj.instanceOf(Outline.Outline, value);

/** The parts of the article's markdown that are read one by one. */
export const blocksOf = (article: Article, markdown: string): TextBlock[] =>
  Obj.instanceOf(Outline.Outline, article) ? outlineBlocks(markdown) : documentBlocks(markdown);

/** The article's text as markdown; `text` is its content, loaded. */
export const markdownOf = (article: Article, text: Text.Text): string =>
  Obj.instanceOf(Markdown.Document, article) ? MarkdownContent.readMarkdown(article, text) : text.content;

export const loadBlocks = Effect.fnUntraced(function* (article: Article) {
  return blocksOf(article, markdownOf(article, yield* Database.load(article.content)));
});
