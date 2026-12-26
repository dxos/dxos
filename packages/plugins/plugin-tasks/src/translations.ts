//
// Copyright 2023 DXOS.org
//

import { Type } from '@dxos/echo';
import { translations as queryTranslations } from '@dxos/react-ui-query/translations';
import { translations as taskTranslations } from '@dxos/react-ui-task/translations';
import type * as Theme from '@dxos/react-ui/Theme';
import { Outline, RemoteSession } from '@dxos/types';

import { Journal } from '#types';

import { TasksNamespace } from './namespace.ts';

export const translations = [
  ...taskTranslations,
  ...queryTranslations,
  {
    'en-US': {
      [Type.getTypename(Journal.Journal)]: {
        'typename.label': 'Journal',
        'typename.label_zero': 'Journals',
        'typename.label_one': 'Journal',
        'typename.label_other': 'Journals',
        'object-name.placeholder': 'New journal',
        'add-object.label': 'Add journal',
        'rename-object.label': 'Rename journal',
        'delete-object.label': 'Delete journal',
        'object-deleted.label': 'Journal deleted',
      },
      [Type.getTypename(Outline.Outline)]: {
        'typename.label': 'Outline',
        'typename.label_zero': 'Outlines',
        'typename.label_one': 'Outline',
        'typename.label_other': 'Outlines',
        'object-name.placeholder': 'New outline',
        'add-object.label': 'Add outline',
        'rename-object.label': 'Rename outline',
        'delete-object.label': 'Delete outline',
        'object-deleted.label': 'Outline deleted',
      },
      [Type.getTypename(RemoteSession.RemoteSession)]: {
        'typename.label': 'Agent session',
        'typename.label_zero': 'Agent sessions',
        'typename.label_one': 'Agent session',
        'typename.label_other': 'Agent sessions',
        'object-name.placeholder': 'New agent session',
        'rename-object.label': 'Rename agent session',
        'delete-object.label': 'Delete agent session',
        'object-deleted.label': 'Agent session deleted',
      },
      [TasksNamespace.key]: {
        'plugin.name': 'Tasks',
        'task-artifacts.label': 'Artifacts',
        'task-questions.label': 'Questions',
        'task-attachments.label': 'Attachments',
        'task-attachment.remove.label': 'Remove attachment',
        'task-attachments.drop-area.label': 'Drop or paste files to attach',
        'task-attachment.uploading.label': 'Uploading {{name}}…',
        'task-set.tasks.label': 'Tasks',
        'task-create.placeholder': 'Add task',
        'move-task-error.title': 'Could not move task',
        'update-task-error.title': 'Could not update task',
        'close.label': 'Close',
        'filter.label': 'Filter tasks',
        'filter.placeholder': 'Filter',
        'filter-clear.label': 'Clear filter',
        'filter-status.label': 'Filter by status',
        'filter-status-all.label': 'Show all statuses',
        'filter-status-none.label': 'Hide all statuses',
        'filter-milestone.label': 'Filter by milestone',
        'filter-milestone-all.label': 'Show all milestones',
        'sort.label': 'Order by',
        'sort-manual.label': 'Manual',
        'sort-status.label': 'Status',
        'sort-priority.label': 'Priority',
        'sort-estimate.label': 'Estimate',
        'sort-created.label': 'Created',
        'sort-updated.label': 'Updated',
        'sort-title.label': 'Title',
        'sort-asc.label': 'Ascending',
        'sort-desc.label': 'Descending',
        'group.label': 'Group by',
        'group-none.label': 'No grouping',
        'group-status.label': 'Status',
        'group-priority.label': 'Priority',
        'group-assignee.label': 'Assignee',
        'group-milestone.label': 'Milestone',
        'group-no-priority.label': 'No priority',
        'group-unassigned.label': 'Unassigned',
        'group-no-milestone.label': 'No milestone',
        'backlog.label': 'Backlog',
        'milestone-progress.label': '{{done}}/{{total}}',
        'delete-object.label': 'Delete object',
        'delete-task.label': 'Delete task',
        'add-sub-task.label': 'Add sub-task',
        'task-deleted.label': 'Task deleted',
        'tasks-deleted.label': 'Tasks deleted',
        'create-outline.label': 'Create outline',
        'outline.placeholder': 'Write notes, plans and next steps',
        'text.placeholder': 'Enter text...',
        'menu.label': 'Menu',

        'meeting-notes.label': 'Notes',
        'today.label': 'Today',
        'start-today.label': "Start today's entry",
        'toggle-calendar.label': 'Toggle calendar',

        'quick-entry.label': 'Add journal entry',
        'quick-entry-dialog.title': 'Quick Journal Entry',
        'quick-entry.placeholder': 'Write something...',
        'quick-entry-cancel.label': 'Cancel',
        'quick-entry-save.label': 'Save',
        'quick-entry-save-and-continue.label': 'Save & Add Another',

        'toggle-checkbox.menu': 'Toggle checkbox',
        'delete-row.menu': 'Delete row',
        'convert-to-task.menu': 'Convert to task',
        'convert-to-view.menu': 'Convert to view',

        'assign-to-agent.menu': 'Assign to {{name}}',
        'assign-pending.message': '{{name}} is working…',

        'view-empty.message': 'No results',
        'view-results.label': 'Results',

        'back.label': 'Back to outline',
      },
    },
  },
] as const satisfies Theme.Resource[];
