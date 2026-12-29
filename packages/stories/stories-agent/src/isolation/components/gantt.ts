//
// Copyright 2026 DXOS.org
//

import { type GanttData, type GanttLane, type GanttMarker, type GanttSegment } from '@dxos/react-ui-trace';
import { Task } from '@dxos/types';

const STATUS: Record<Task.Status, GanttLane['status']> = {
  backlog: 'pending',
  todo: 'pending',
  started: 'running',
  blocked: 'blocked',
  review: 'review',
  done: 'done',
  cancelled: 'done',
  duplicate: 'done',
  failed: 'failed',
};

const STATUS_CHANGE = /\bStatus (?:set|changed from \w+) to (\w+)/;

/** The stretches a task was worked, from the status moves in its log. A wait for the operator is a gap. */
const segmentsOf = (task: Task.Task): GanttSegment[] => {
  const segments: { start: number; end?: number }[] = [];
  for (const entry of task.history ?? []) {
    const status = entry.event === 'updated' ? STATUS_CHANGE.exec(entry.description ?? '')?.[1] : undefined;
    const open = segments.at(-1);
    if (status === 'started') {
      segments.push({ start: Date.parse(entry.date) });
    } else if (status !== undefined && open && open.end === undefined) {
      open.end = Date.parse(entry.date);
    }
  }
  return segments;
};

const markersOf = (task: Task.Task): GanttMarker[] =>
  Task.getQuestions(task.history).flatMap(({ question, answer }): GanttMarker[] => [
    {
      id: question.id,
      laneId: task.id,
      kind: 'question',
      timestamp: Date.parse(question.date),
      label: question.context ?? question.text,
      level: 'warn',
      ...(answer ? { wait: { until: answer.id } } : { pending: true }),
    },
    ...(answer
      ? [
          {
            id: answer.id,
            laneId: task.id,
            kind: 'answer',
            timestamp: Date.parse(answer.date),
            label: `${answer.actor?.name ?? 'Operator'}: ${answer.answer}`,
          },
        ]
      : []),
  ]);

/** What a group's own lane shows: waiting for the operator first, then work under way. */
const statusOf = (tasks: readonly Task.Task[]): GanttLane['status'] =>
  tasks.some(({ status }) => status === 'blocked')
    ? 'blocked'
    : tasks.every(({ status }) => status === 'done')
      ? 'done'
      : 'running';

export type TaskGroup = { readonly id: string; readonly label: string; readonly tasks: readonly Task.Task[] };

/** Tasks as the chart draws them: a band for each group, headed by its name, then each task with its steps under it. */
export const toGantt = (
  groups: readonly TaskGroup[],
): Required<Pick<GanttData, 'groups' | 'lanes' | 'markers' | 'range'>> | undefined => {
  const lanes = groups.flatMap(({ id, label, tasks }) => [
    // The chart draws no group names, so a lane without work carries each.
    { id, label, status: statusOf(tasks), groupId: id, segments: [] },
    ...tasks.map((task): GanttLane => {
      const parent = Task.getParentTask(task);
      return {
        id: task.id,
        label: task.title,
        status: STATUS[task.status ?? 'todo'],
        groupId: id,
        parentId: parent?.id ?? id,
        segments: segmentsOf(task),
      };
    }),
  ]);
  const markers = groups.flatMap(({ tasks }) => tasks.flatMap(markersOf));
  const times = [
    ...lanes.flatMap(({ segments = [] }) => segments.flatMap(({ start, end }) => [start, end ?? start])),
    ...markers.map(({ timestamp }) => timestamp),
  ];
  return times.length === 0
    ? undefined
    : {
        groups: groups.map(({ id }) => ({ id })),
        lanes,
        markers,
        range: { start: Math.min(...times), end: Math.max(...times) },
      };
};
