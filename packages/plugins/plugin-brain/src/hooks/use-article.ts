//
// Copyright 2026 DXOS.org
//

import { useMemo } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Obj } from '@dxos/echo';
import { useObject, useResolveRef } from '@dxos/echo-react';
import { type TextBlock, Profile, blockSource } from '@dxos/pipeline-conversation';
import * as ClientCapabilities from '@dxos/plugin-client/ClientCapabilities';

import { type Article, blocksOf, markdownOf } from '../article-text.ts';
import { useFacts } from './use-facts.ts';

/** The article's present text in the parts it is read by, with the source that each one's facts are filed under. */
export const useArticleBlocks = (article: Article): ReadonlyMap<string, TextBlock> => {
  const text = useResolveRef(article.content);
  const [content] = useObject(article.content, 'content');
  return useMemo(() => {
    // `content` is what tells of a change; a rich text body is read from the object itself.
    const markdown = text && content !== undefined ? markdownOf(article, text) : '';
    return new Map(blocksOf(article, markdown).map((block) => [blockSource(article, block.key), block]));
  }, [article, text, content]);
};

/** The facts read from the article's present text, in its order; undefined until they are read. */
export const useArticleFacts = (article: Article, blocks: ReadonlyMap<string, TextBlock>) => {
  const client = Hooks.useCapability(ClientCapabilities.Client);
  const stored = useFacts(client, Obj.getDatabase(article)?.spaceId, Profile.uriOf(article));
  return useMemo(() => {
    const order = new Map([...blocks.keys()].map((source, index) => [source, index]));
    // The rest was read from text that is gone, or that has not arrived on this device.
    return stored
      ?.filter(({ attribution }) => order.has(attribution.source))
      .sort((left, right) => (order.get(left.attribution.source) ?? 0) - (order.get(right.attribution.source) ?? 0));
  }, [stored, blocks]);
};
