//
// Copyright 2025 DXOS.org
//

// @import-as-namespace

import * as Operation from '@dxos/compute/Operation';
import * as OperationHandlerSet from '@dxos/compute/OperationHandlerSet';

import { OutlineOperation, RemoteSessionOperation, TaskOperation } from '#types';

export const handlers = OperationHandlerSet.lazy([
  TaskOperation.AcceptTask.pipe(Operation.lazyHandler(() => import('./accept-task.ts'))),
  TaskOperation.AddArtifact.pipe(Operation.lazyHandler(() => import('./add-artifact.ts'))),
  TaskOperation.AddAttachment.pipe(Operation.lazyHandler(() => import('./add-attachment.ts'))),
  OutlineOperation.AnswerMention.pipe(Operation.lazyHandler(() => import('./answer-mention.ts'))),
  TaskOperation.AnswerQuestion.pipe(Operation.lazyHandler(() => import('./answer-question.ts'))),
  TaskOperation.AskQuestion.pipe(Operation.lazyHandler(() => import('./ask-question.ts'))),
  OutlineOperation.ConvertToTask.pipe(Operation.lazyHandler(() => import('./convert-to-task.ts'))),
  TaskOperation.CreateMilestone.pipe(Operation.lazyHandler(() => import('./create-milestone.ts'))),
  TaskOperation.CreateTask.pipe(Operation.lazyHandler(() => import('./create-task.ts'))),
  TaskOperation.DeleteMilestone.pipe(Operation.lazyHandler(() => import('./delete-milestone.ts'))),
  TaskOperation.DeleteTask.pipe(Operation.lazyHandler(() => import('./delete-task.ts'))),
  OutlineOperation.GetOutline.pipe(Operation.lazyHandler(() => import('./get-outline.ts'))),
  TaskOperation.ListMilestones.pipe(Operation.lazyHandler(() => import('./list-milestones.ts'))),
  RemoteSessionOperation.ListSessions.pipe(Operation.lazyHandler(() => import('./list-sessions.ts'))),
  TaskOperation.ListTasks.pipe(Operation.lazyHandler(() => import('./list-tasks.ts'))),
  TaskOperation.MoveMilestone.pipe(Operation.lazyHandler(() => import('./move-milestone.ts'))),
  TaskOperation.MoveTask.pipe(Operation.lazyHandler(() => import('./move-task.ts'))),
  TaskOperation.MoveTaskToSet.pipe(Operation.lazyHandler(() => import('./move-task-to-set.ts'))),
  OutlineOperation.QuickJournalEntry.pipe(Operation.lazyHandler(() => import('./quick-entry.ts'))),
  RemoteSessionOperation.RecordSession.pipe(Operation.lazyHandler(() => import('./report-session.ts'))),
  TaskOperation.RemoveAttachment.pipe(Operation.lazyHandler(() => import('./remove-attachment.ts'))),
  OutlineOperation.UpdateOutlineItem.pipe(Operation.lazyHandler(() => import('./update-outline-item.ts'))),
  TaskOperation.RestoreTasks.pipe(Operation.lazyHandler(() => import('./restore-tasks.ts'))),
  OutlineOperation.UpdateOutline.pipe(Operation.lazyHandler(() => import('./update-outline.ts'))),
  TaskOperation.UpdateTask.pipe(Operation.lazyHandler(() => import('./update-task.ts'))),
]);
