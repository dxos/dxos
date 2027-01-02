//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { Support } from '#types';

import { SupportNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(Support.Ticket)]: {
        'typename.label': 'Support ticket',
        'typename.label_zero': 'Support tickets',
        'typename.label_one': 'Support ticket',
        'typename.label_other': 'Support tickets',
        'object-name.placeholder': 'New ticket',
        'add-object.label': 'Add ticket',
        'rename-object.label': 'Rename ticket',
        'delete-object.label': 'Delete ticket',
        'object-deleted.label': 'Ticket deleted',
      },
      [SupportNamespace.key]: {
        'plugin.name': 'Support',
        'title.label': 'Title',
        'body.label': 'Description',
        'resolution.label': 'Resolution',
        'status-open.label': 'Open',
        'status-in_progress.label': 'In progress',
        'status-resolved.label': 'Resolved',
        'mark-in-progress.button': 'Mark in progress',
        'resolve.button': 'Resolve',
        'reopen.button': 'Reopen',
        // Help companion (plank-companion--help surface, shows owning plugin's meta.description).
        'help-companion.label': 'Help',
        // Welcome tour card.
        'tour-next.label': 'Next',
        'tour-back.label': 'Back',
        'tour-close.label': 'Close tour',
        'tour-done.label': 'Done',
        // Feedback (deck-companion--help surface).
        'help.label': 'Feedback & Support',
        // Discord (deck-companion--discord surface).
        'discord.label': 'Discord',
        'discord-loading.message': 'Loading…',
        'discord-unavailable.message': 'Discord widget unavailable.',
        'members-online.label_one': '{{count}} member online',
        'members-online.label_other': '{{count}} members online',
        'join-discord.button': 'Join Discord',
        'feedback-textarea.label': 'Feedback',
        'feedback-textarea.placeholder': 'Please enter your feedback, technical issue, or feature request.',
        'include-debug-logs.label': 'Include debug logs',
        'send-feedback.label': 'Submit report to Discord',
        'sending-feedback.label': 'Sending…',
        'public-report.description':
          'NOTE: This form posts to our public Discord help channel (including screenshot). Logs are internal only.',
        'discord-presence-team.label': '{{count}} team',
        'discord-presence-members.label': '{{count}} members',
        'discord-presence-online.label': 'Online:',
        'download-logs.label': 'Download logs',
        'feedback-toast.label': 'Thank you for your feedback!',
        'feedback-toast.description': 'We will review your feedback and get back to you as soon as possible.',
        'feedback-toast-no-screenshot.description':
          'We will review your feedback and get back to you as soon as possible. (Screenshot could not be attached.)',
        'feedback-failed-toast.label': 'Report not sent',
        'feedback-failed-toast.description':
          'Support is unavailable right now. Your report is still in the form; please try again in a moment.',
        'discord-feedback-toast.label': 'Help thread started in Discord',
        'open-thread.label': 'Open thread',
        // Quick report dialog (files a Linear issue).
        'report-issue-dialog.title': 'Report an issue',
        'report-issue-submit.label': 'Report',
        'report-not-queued.message': 'The report could not be saved. Please try again.',
        'report-unavailable.message': 'Reporting needs a signed-in identity and a configured support service.',
        'report-submitting-toast.label': 'Submitting report…',
        'report-delayed-toast.label': 'Report saved, not filed yet',
        'report-delayed-toast.description': 'It could not be sent, and will be retried in the background.',
        'report-filed-toast.label': 'Issue filed',
        'open-issue.label': 'Open in Linear',
        'report-refused-toast.label': 'Report not filed',
        'report-refused-toast.description': 'Filing Linear issues is limited to internal accounts.',
        // Welcome tour + keyboard shortcuts (absorbed from plugin-help).
        'open-help-tour.message': 'Show welcome tour',
        'open-shortcuts.label': 'Show shortcuts',
        'shortcuts-dialog.title': 'Shortcuts',
        'welcome.title': 'Welcome to Composer',
        'welcome.description':
          'Open a ticket from the Support assistant, or start the guided tour to learn how to get started.',
        'start-tour.button': 'Start tour',
        // Help menu (status-indicator surface; right-rail ? dropdown).
        'help-menu.label': 'Help & resources',
        'help-menu-update.label': 'Help & resources, update available',
        'docs.label': 'Documentation',
        'shortcuts.label': 'Keyboard shortcuts',
        'github.label': 'GitHub',
        'download-apps.label': 'Download apps',
        'about.label': 'About Composer',
        'released.message': 'Released {{released}}',
        'update-check.label': 'Check for updates',
        'update-checking.message': 'Checking for updates…',
        'update-up-to-date.message': 'Composer is up to date',
        'update-failed.message': 'Update failed. Try again.',
        'update-available.message': '{{version}} available',
        'update-download.label': 'Download update',
        'update-downloading.message': 'Downloading… {{percent}}%',
        'update-restart.label': 'Restart to update',
      },
    },
  },
] as const satisfies Theme.Resource[];
