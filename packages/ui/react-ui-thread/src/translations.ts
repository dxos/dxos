//
// Copyright 2023 DXOS.org
//

import { translations as chatTranslations } from '@dxos/react-ui-chat/translations';
import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-thread';

export const translations = [
  ...chatTranslations,
  {
    'en-US': {
      [translationKey]: {
        'plugin.name': 'Threads',
        'thread-title.placeholder': 'New thread',
        'thread-title.label': 'Title',
        'delete-thread.label': 'Delete',
        'select-thread.label': 'Select comment',
        'create-thread.label': 'Create thread',
        'message.placeholder': 'Enter message...',
        'comment.placeholder': 'Enter comment...',
        'settings-standalone.label': 'Enable standalone thread creation',
        'anonymous.label': 'Anonymous',
        'just-now.label': 'just now',
        'edit-message.label': 'Edit',
        'editing-message.label': 'Editing message',
        'save-message.label': 'Save',
        'cancel-edit.label': 'Cancel',
        'reply-message.label': 'Reply',
        'react-plus-one.label': '+1',
        'react-thanks.label': 'Thanks',
        'react-love.label': 'Love',
        'reactions.label': 'Reactions',
        'replying-to.label': 'Replying to {{name}}',
        'cancel-reply.label': 'Cancel reply',
        'original-unavailable.message': 'Original message unavailable',
        'message-toolbar.label': 'Message actions',
        'delete-message.label': 'Delete',
        'stop-message.label': 'Stop',
        'accept-proposal.label': 'Accept proposal',
        'accept-change.label': 'Accept change',
        'reject-change.label': 'Reject change',
        'scroll-to-bottom.label': 'Go to the newest message',
      },
    },
  },
] as const satisfies Theme.Resource[];
