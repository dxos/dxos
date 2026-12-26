//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { Obj } from '@dxos/echo';

import { isArticle } from '../../article-text.ts';
import { useConversation } from '../../hooks/use-conversation.ts';
import { ArticleInsights } from './ArticleInsights.tsx';
import { ConversationInsights } from './ConversationInsights.tsx';
import { InsightsPanel } from './InsightsPanel.tsx';

export type InsightsCompanionProps = {
  /** The object it is shown beside. */
  companionTo: Obj.Unknown;
  /** The app-graph node of that object. */
  attendableId?: string;
};

/**
 * What is known about the object beside it: the names in it, the facts read from it, and the runs that read them. An
 * object that is not read itself, such as a project, shows what its space knows.
 */
export const InsightsCompanion = ({ companionTo, attendableId }: InsightsCompanionProps) => {
  const conversation = useConversation(companionTo, attendableId);
  const spaceId = Obj.getDatabase(companionTo)?.spaceId;
  if (!spaceId) {
    return null;
  }
  if (conversation) {
    return (
      <ConversationInsights
        key={conversation.uri}
        spaceId={spaceId}
        conversation={conversation}
        attendableId={attendableId}
      />
    );
  }
  if (isArticle(companionTo)) {
    return <ArticleInsights key={Obj.getURI(companionTo)} spaceId={spaceId} article={companionTo} />;
  }
  return <InsightsPanel spaceId={spaceId} />;
};

InsightsCompanion.displayName = 'InsightsCompanion';
