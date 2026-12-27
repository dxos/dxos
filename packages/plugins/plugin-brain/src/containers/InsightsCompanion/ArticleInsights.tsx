//
// Copyright 2026 DXOS.org
//

import { EditorView } from '@codemirror/view';
import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import { Obj, Ref } from '@dxos/echo';
import { type Fact } from '@dxos/echo-memory';
import { useQuery } from '@dxos/echo-react';
import { type SpaceId } from '@dxos/keys';
import { Profile, findQuote } from '@dxos/pipeline-conversation';
import * as UiHooks from '@dxos/react-ui/Hooks';
import { Outline } from '@dxos/types';

import { BrainCapabilities, BrainOperation, ArticleInsights as Settings } from '#types';

import { type Article } from '../../article-text.ts';
import { useArticleBlocks, useArticleFacts } from '../../hooks/use-article.ts';
import { BrainNamespace } from '../../namespace.ts';
import { InsightsPanel } from './InsightsPanel.tsx';
import { ReadingSwitch } from './ReadingSwitch.tsx';

/** Characters of a paragraph that stand for it where it is under no heading. */
const EXCERPT = 60;

export type ArticleInsightsProps = { spaceId: SpaceId; article: Article };

/** The names in a document or an outline and the facts read from it, with the switch that starts and stops reading it. */
export const ArticleInsights = ({ spaceId, article }: ArticleInsightsProps) => {
  const { t } = UiHooks.useTranslation(BrainNamespace.key);
  const blocks = useArticleBlocks(article);
  const facts = useArticleFacts(article, blocks);
  const isOutline = Obj.instanceOf(Outline.Outline, article);
  const { enabled, reading, error, toggle, readAgain } = useReading(spaceId, article);

  const subject = useMemo(
    () => ({
      uri: Profile.uriOf(article),
      label: t(isOutline ? 'insights-scope-outline.label' : 'insights-scope-document.label'),
      text: [...blocks.values()].map(({ text }) => text).join('\n'),
      facts,
      spaceFirst: true,
    }),
    [article, isOutline, blocks, facts, t],
  );

  const sourceLabel = useCallback(
    (source: string) => {
      const block = blocks.get(source);
      if (!block) {
        return undefined;
      }
      return block.path.length > 0
        ? block.path.join(' › ')
        : block.text.length > EXCERPT
          ? `${block.text.slice(0, EXCERPT)}…`
          : block.text;
    },
    [blocks],
  );

  const [editors] = Hooks.useCapabilities(BrainCapabilities.ArticleEditors);
  const handleSelect = useCallback(
    ({ assertion, attribution }: Fact.Fact) => {
      const view = editors?.get(Obj.getURI(article));
      const block = blocks.get(attribution.source);
      const range =
        view &&
        block &&
        findQuote(view.state.doc.toString(), { outline: isOutline, key: block.key, quote: assertion.quote });
      if (range) {
        view.dispatch({
          selection: { anchor: range.from, head: range.to },
          effects: EditorView.scrollIntoView(range.from, { y: 'center' }),
        });
      }
    },
    [editors, article, isOutline, blocks],
  );

  return (
    <InsightsPanel spaceId={spaceId} subject={subject} sourceLabel={sourceLabel} onSelect={handleSelect}>
      <ReadingSwitch
        title={t(enabled ? 'extract-on.title' : isOutline ? 'extract-outline.title' : 'extract-document.title')}
        message={
          reading
            ? t('extract-reading.message')
            : enabled
              ? t('extract-article-on.message')
              : t(isOutline ? 'extract-outline-off.message' : 'extract-document-off.message', { total: blocks.size })
        }
        error={error && t('extract-failed.message', { error })}
        enabled={enabled}
        onToggle={toggle}
        onReadAgain={reading ? undefined : readAgain}
      />
    </InsightsPanel>
  );
};

/** Whether the article is read for facts, and what starts, stops and repeats it. */
const useReading = (spaceId: SpaceId, article: Article) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const found = useQuery(Obj.getDatabase(article), Settings.query(article));
  const enabled = useAtomValue(
    useMemo(
      () =>
        Atom.make((get) => {
          found.forEach((settings) => get(Obj.atomProperty(settings, 'facts')));
          return Settings.isFactsEnabled(found);
        }),
      [found],
    ),
  );
  const [reading, setReading] = useState(false);
  const [error, setError] = useState<string>();

  const read = useCallback(
    async (options: { again?: boolean } = {}) => {
      setReading(true);
      const { error } = await invokePromise(
        BrainOperation.AnalyzeArticle,
        { subject: Ref.make(article), ...options },
        { spaceId },
      );
      setReading(false);
      setError(error?.message);
    },
    [invokePromise, article, spaceId],
  );

  // Reads what is unread, which is all a rich text document gets: its editor does not report what is typed.
  useEffect(() => void read(), [read]);

  const toggle = useCallback(async () => {
    const { error } = await invokePromise(
      BrainOperation.SetArticleAnalysis,
      { subject: Ref.make(article), enabled: !enabled },
      { spaceId },
    );
    setError(error?.message);
    // Here, not on every device that shows the article, as each would pay for it.
    if (!error && !enabled) {
      await read();
    }
  }, [invokePromise, article, spaceId, enabled, read]);

  // The first read finds out only when it runs whether it may.
  return {
    enabled,
    reading: enabled && reading,
    error,
    toggle,
    readAgain: useCallback(() => read({ again: true }), [read]),
  };
};
