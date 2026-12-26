//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as Operation from '@dxos/compute/Operation';
import { Database } from '@dxos/echo';
import { invariant } from '@dxos/invariant';

import { ArticleInsights, BrainOperation } from '#types';

import { isArticle } from '../article-text.ts';

const handler = BrainOperation.SetArticleAnalysis.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* ({ subject: subjectRef, enabled }) {
      const subject = yield* Database.load(subjectRef);
      invariant(isArticle(subject), 'Not a document or an outline');
      yield* ArticleInsights.setFactsEnabled(subject, enabled);
    }),
  ),
  Operation.opaqueHandler,
);

export default handler;
