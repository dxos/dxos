//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Semaphore from 'effect/Semaphore';

import * as Operation from '@dxos/compute/Operation';
import { Database, Obj } from '@dxos/echo';
import { log } from '@dxos/log';
import { analyzeText } from '@dxos/pipeline-conversation';
import { Outline } from '@dxos/types';

import { ArticleInsights, BrainOperation } from '#types';

import { type Article, isArticle, loadBlocks } from '../article-text.ts';
import { recordRun } from './record-run.ts';

const NOTHING = { read: 0, facts: 0, forgotten: 0 };

const locks = new WeakMap<Article, Semaphore.Semaphore>();

type Session = { readonly present: ReadonlySet<string>; readonly edited: ReadonlySet<string> };

/** What each article said when this device last read it, and what was written in it here since the app started. */
const sessions = new WeakMap<Article, Session>();

/** One run at a time for each article, as two would each pay for the same paragraphs. */
const lockOf = (article: Article): Semaphore.Semaphore => {
  const lock = locks.get(article) ?? Semaphore.makeUnsafe(1);
  locks.set(article, lock);
  return lock;
};

const turnedOff = (insights: ArticleInsights.ArticleInsights) =>
  Effect.callback<void>((resume) => {
    const check = () => {
      if (!insights.facts.enabled) {
        resume(Effect.void);
      }
    };
    const unsubscribe = Obj.subscribe(insights, check);
    check();
    return Effect.sync(unsubscribe);
  });

const handler = BrainOperation.AnalyzeArticle.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject: subjectRef, edited, removed = [], again }) {
      const subject = yield* Database.load(subjectRef);
      if (!isArticle(subject)) {
        log.warn('not a document or an outline', { subject: subjectRef.uri });
        return NOTHING;
      }
      return yield* lockOf(subject).withPermit(
        Effect.gen(function* () {
          const insights = yield* ArticleInsights.find(subject);
          if (!insights?.facts.enabled) {
            return NOTHING;
          }
          const blocks = yield* loadBlocks(subject);
          const session = sessions.get(subject);
          const present = new Set(blocks.map(({ key }) => key));
          // This device's copy only moves forward, so what it said before and says no more was removed. An edit alone
          // does not tell: a run can read a sentence that is still being typed.
          const gone = new Set([...removed, ...(session?.present ?? [])]).difference(present);
          // With what was written earlier, as reading that may have failed; what was read is not read again.
          const written = new Set([...(session?.edited ?? []), ...(edited ?? [])]).intersection(present);
          // Until this run is through, so that one that stops early leaves nothing out.
          sessions.set(subject, { present: present.union(session?.present ?? new Set()), edited: written });
          const title = Obj.getLabel(subject);
          const isOutline = Obj.instanceOf(Outline.Outline, subject);
          let done = NOTHING;
          return yield* recordRun(
            { subject, name: title ?? (isOutline ? 'Outline' : 'Document'), unit: isOutline ? 'items' : 'paragraphs' },
            (onProgress) =>
              analyzeText(subject, {
                again,
                edited: edited && [...written],
                removed: [...gone],
                title,
                blocks,
                onProgress: (progress) => {
                  done = { ...NOTHING, read: progress.read, facts: progress.facts };
                  onProgress(progress);
                },
              }).pipe(Effect.tap(() => Effect.sync(() => sessions.set(subject, { present, edited: written })))),
          ).pipe(
            // Each batch is stored as it is read, so stopping between them keeps the ones before.
            Effect.raceFirst(turnedOff(insights).pipe(Effect.map(() => done))),
          );
        }),
      );
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
