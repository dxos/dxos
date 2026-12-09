//
// Copyright 2023 DXOS.org
//

import { Type } from '@dxos/echo';
import { translations as cardTranslations } from '@dxos/react-ui-card/translations';
import { translations as componentsTranslations } from '@dxos/react-ui-components/translations';
import { translations as queryTranslations } from '@dxos/react-ui-query/translations';
import type * as Theme from '@dxos/react-ui/Theme';
import { Message } from '@dxos/types';

import { Calendar, Mailbox } from '#types';

import { InboxNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Mailbox.Mailbox)]: {
        'typename.label': 'Mailbox',
        'typename.label_zero': 'Mailboxes',
        'typename.label_one': 'Mailbox',
        'typename.label_other': 'Mailboxes',
        'object-name.placeholder': 'New mailbox',
        'add-object.label': 'Add mailbox',
        'rename-object.label': 'Rename mailbox',
        'delete-object.label': 'Delete mailbox',
        'object-deleted.label': 'Mailbox deleted',
      },
      [Type.getTypename(Message.Message)]: {
        'typename.label': 'Message',
        'typename.label_zero': 'Messages',
        'typename.label_one': 'Message',
        'typename.label_other': 'Messages',
        'object-name.placeholder': 'New message',
        'add-object.label': 'Add message',
        'rename-object.label': 'Rename message',
        'delete-object.label': 'Delete message',
        'object-deleted.label': 'Message deleted',
      },
      [Type.getTypename(Calendar.Calendar)]: {
        'typename.label': 'Calendar',
        'typename.label_zero': 'Calendars',
        'typename.label_one': 'Calendar',
        'typename.label_other': 'Calendars',
        'object-name.placeholder': 'New calendar',
        'add-object.label': 'Add calendar',
        'rename-object.label': 'Rename calendar',
        'delete-object.label': 'Delete calendar',
        'object-deleted.label': 'Calendar deleted',
      },
      [InboxNamespace.key]: {
        'plugin.name': 'Inbox',

        'no-message.message': 'Select a message to view it',

        'action-delete.menu': 'Delete',
        'action-mark-read.menu': 'Mark as read',
        'message.label': 'Message',
        'draft.label': 'New message',
        'event.label': 'Event',
        'facts.label': 'Facts',

        'no-connections.label': 'No connections configured',

        'sync-mailbox.label': 'Sync',
        'empty-mailbox.message': 'No messages',

        'analyze-mailbox.label': 'Analyze',
        'stop-analyze-mailbox.label': 'Stop',
        'sync-calendar.label': 'Sync calendar',
        'empty-calendar.message': 'Calendar empty',

        'event-add-attendee.placeholder': 'Add a person by name, or enter an email',

        'attachment-type.label': 'Attachment',
        'mailbox-account.label': 'Account',
        'mailbox-account.placeholder': 'Select account...',
        'mailbox-sync.label': 'Mailbox Sync',

        'calendar-account.label': 'Account',
        'calendar-account.placeholder': 'Select account...',
        'calendar-sync.label': 'Calendar Sync',

        'enable-background-sync.label': 'Enable background sync',
        'enabling-background-sync.label': 'Enabling...',
        'disable-background-sync.label': 'Disable background sync',
        'view-trigger.label': 'View trigger',

        'view-mode.menu': 'View mode',
        'view-mode-html.menu': 'HTML',
        'view-mode-markdown.menu': 'Markdown',
        'view-mode-plain.menu': 'Plain text',

        'event-untitled.label': 'Untitled',
        'event-all-day.label': 'All day',
        'event-duration.placeholder': 'Duration',
        'event-duration-custom.label': 'Custom end…',
        'event-toolbar.menu': 'Actions',
        'event-toolbar-open.menu': 'Open',
        'event-toolbar-save.menu': 'Save to calendar',
        'event-toolbar-more.menu': 'More',
        'star-event.label': 'Star event',
        'unstar-event.label': 'Unstar event',
        'event-toolbar-delete.menu': 'Delete event',

        'calendar-toolbar.menu': 'Calendar toolbar',
        'calendar-toolbar-create-event.menu': 'Create event',
        'calendar-toolbar-filter.menu': 'Filter events',
        'calendar-toolbar-sync.menu': 'Save events to calendar',

        'conversation-toolbar.label': 'Conversation toolbar',
        'collapse-all.menu': 'Collapse all',
        'expand-all.menu': 'Expand all',
        'message-toolbar.label': 'Message toolbar',
        'message-toolbar-open.menu': 'Open',
        'message-toolbar-reply.menu': 'Reply',
        'message-toolbar-reply-all.menu': 'Reply All',
        'message-toolbar-forward.menu': 'Forward',
        'message-toolbar-ai-reply.menu': 'AI reply',
        'message-toolbar-archive.menu': 'Archive',
        'message-toolbar-create-project.menu': 'Create Project',
        'message-toolbar-move-to-inbox.menu': 'Move to Inbox',
        'draft-toolbar.label': 'Draft toolbar',
        'draft-toolbar-generate.menu': 'Generate reply',
        'message-toolbar-delete.menu': 'Delete',
        'message-toolbar-extract.menu': 'Extract',
        'message-toolbar-load-images.menu': 'Load remote images',
        'message-toolbar-collapse.label': 'Collapse message',

        'message-body.placeholder': 'Enter message text...',

        'mailbox-toolbar.title': 'Mailbox toolbar',
        'mailbox-toolbar-sort.menu': 'Sort messages',
        'mailbox-toolbar-extract.menu': 'Extract',
        'mailbox-toolbar-filter.menu': 'Filter messages',
        'mailbox-toolbar-layout-board.menu': 'Show topic columns',
        'mailbox-toolbar-layout-list.menu': 'Show list',
        'message-mark-read.label': 'Mark as read',
        'message-mark-unread.label': 'Mark as unread',

        'topic-board-unsorted-column.label': 'Unsorted',
        'topic-board-new-column.label': 'New topic',
        'topic-board-new-column.description': 'Drop a conversation here to start a topic.',
        'topic-board-delete-column.label': 'Remove topic',
        'topic-board-column-menu.label': 'Topic actions',
        'topic-board-load-more.label': 'Load more messages',
        'topic-board-jump-to-head.label': 'Back to the first page',
        'document-edit.label': 'Edit',
        'document-save.label': 'Save',
        'document-cancel.label': 'Cancel',

        'query-filter-save-button.label': 'Save',
        'query-filter-clear-button.label': 'Clear',

        'save-filter.placeholder': 'Filter name',
        'save-filter.button': 'Save',
        'rename-filter.label': 'Rename filter',
        'delete-filter.label': 'Delete filter',

        'mailboxes-section.label': 'Mailboxes',
        'inbox.label': 'Inbox',
        'starred.label': 'Starred',
        'important.label': 'Important',
        'all-mail.label': 'All Mail',
        'sent.label': 'Sent',
        'drafts.label': 'Drafts',
        'subscriptions.label': 'Subscriptions',
        'subscriptions.toolbar.title': 'Subscriptions toolbar',
        'subscriptions.empty.message': 'No bulk-mail subscriptions found.',
        'subscriptions.filter.placeholder': 'Filter subscriptions…',
        'subscriptions.no-results.message': 'No matching subscriptions.',
        'subscriptions.count.label': '{{email}} · {{count}} messages',
        'subscriptions.remove.label_zero': 'Remove',
        'subscriptions.remove.label_one': 'Remove ({{count}})',
        'subscriptions.remove.label_other': 'Remove ({{count}})',
        'create-draft.label': 'Create draft',

        'related-contacts.title': 'Related contacts',
        'recent-events.title': 'Recent events',
        'upcoming-events.title': 'Upcoming events',
        'related-messages.title': 'Recent messages',

        'compose-email.label': 'Compose email',
        'compose-email-dialog.title': 'Compose Email',
        'close.label': 'Close',
        'send-email-button.label': 'Send',
        'send-email-success.title': 'Message sent',
        'send-email-error.title': 'Failed to send email',
        'draft-message.title': 'Draft',
        'conversation-summary.title': 'Summary',
        'summary-provenance.label': '{{model}} · {{age}}',
        'delete-draft-button.label': 'Delete draft',
        'send-as-email.label': 'Send as email',

        'draft-to.label': 'To',
        'draft-to.placeholder': 'Recipients',
        'draft-cc.label': 'Cc',
        'draft-bcc.label': 'Bcc',
        'draft-subject.label': 'Subject',
        'draft-subject.placeholder': 'Message subject',
        'draft-body.label': 'Body',
        'draft-body.placeholder': 'Write your message...',

        'open-calendar.button': 'Open calendar',
        'open-profile.button': 'Open profile',
        'saved-filter-name.label': 'Filter name',
      },
    },
  },
  ...cardTranslations,
  ...componentsTranslations,
  ...queryTranslations,
] as const satisfies Theme.Resource[];
