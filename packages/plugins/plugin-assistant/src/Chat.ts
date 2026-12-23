//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { Chat as ChatParts } from './components/Chat/index.ts';

export const { Root, Toolbar, Content, Prompt, Activity, Goals, Suggestions, Status, Thread, Outline } = ChatParts;
export { ObjectCard, ObjectCardWidget, objectCardWidget } from './components/Chat/index.ts';
export type {
  ChatContentProps as ContentProps,
  ChatContextValue as ContextValue,
  ChatEvent as Event,
  ObjectCardProps,
  ObjectCardWidgetProps,
  ChatOutlineProps as OutlineProps,
  ChatPromptProps as PromptProps,
  ChatReportContextValue as ReportContextValue,
  ChatRequestTiming as RequestTiming,
  ChatRootProps as RootProps,
  ChatSuggestionsProps as SuggestionsProps,
  ChatThreadProps as ThreadProps,
  ChatToolbarProps as ToolbarProps,
} from './components/Chat/index.ts';
export { ReplayChatModel } from './chat-model/index.ts';
export type { ChatModel as Model } from './chat-model/index.ts';
export { laneHues } from './chat-model/lanes.ts';
export { LaneHeader, type ThreadLane } from '@dxos/react-ui-assistant';
