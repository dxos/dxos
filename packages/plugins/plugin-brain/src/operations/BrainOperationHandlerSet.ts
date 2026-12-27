//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { BrainOperation } from '#types';

export const handlers = OperationHandlerSet.lazy([
  BrainOperation.AnalyzeConversation.pipe(Operation.lazyHandler(() => import('./analyze-conversation.ts'))),
  BrainOperation.SetConversationAnalysis.pipe(Operation.lazyHandler(() => import('./set-conversation-analysis.ts'))),
  BrainOperation.AnalyzeArticle.pipe(Operation.lazyHandler(() => import('./analyze-article.ts'))),
  BrainOperation.SetArticleAnalysis.pipe(Operation.lazyHandler(() => import('./set-article-analysis.ts'))),
  BrainOperation.AnalyzeMailbox.pipe(Operation.lazyHandler(() => import('./analyze-mailbox.ts'))),
  BrainOperation.QueryFacts.pipe(Operation.lazyHandler(() => import('./query-facts.ts'))),
  BrainOperation.QuerySparql.pipe(Operation.lazyHandler(() => import('./query-sparql.ts'))),
  BrainOperation.SummarizeSubject.pipe(Operation.lazyHandler(() => import('./summarize-subject.ts'))),
  BrainOperation.GenerateReply.pipe(Operation.lazyHandler(() => import('./generate-reply.ts'))),
]);
