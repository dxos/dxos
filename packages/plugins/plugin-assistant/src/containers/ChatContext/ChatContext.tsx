//
// Copyright 2026 DXOS.org
//

import React from 'react';

import { ChatContextPanel, type ChatContextPanelProps } from '#components';
import { useRequestInfo } from '#hooks';

/** What a chat's surface hands its context section. */
export type ChatContextProps = Omit<ChatContextPanelProps, 'request' | 'messages'>;

/** The context section of a chat's details: its objects and skills, and what fills the model's context window. */
export const ChatContext = (props: ChatContextProps) => {
  const request = useRequestInfo(props);
  return <ChatContextPanel {...props} request={request} />;
};

ChatContext.displayName = 'ChatContext';
