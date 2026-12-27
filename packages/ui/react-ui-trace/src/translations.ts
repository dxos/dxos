//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-trace';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'no-commits.message': 'No events yet',

        'gantt-axis-time.label': 'Fit to time',
        'gantt-axis-unit.label': 'One step per event',
        'gantt-legend-stats.label': 'Show usage',
        'gantt-legend-title.label': 'Show titles',
        'gantt-chart.label': 'Timeline',

        'trace.label': 'Trace',
        'trace-processes.label': 'Processes',
        'trace-details.label': 'Details',
        'trace-sessions.label': 'Sessions',

        'session-companion.label': 'Companion',
        'session-context.label': 'Context',
        'session-task.label': 'Task',
        'sessions-empty.message': 'No sessions',

        'trace-filter.menu': 'Filter processes',
        'trace-clear-selection.label': 'Clear process selection',
        'trace-filter-all.label': 'Show all',
        'trace-filter-none.label': 'Hide all',
        'trace-environment-app.label': 'App',
        'trace-environment-space.label': 'Space',
        'trace-environment-conversation.label': 'Conversation',

        'process-remote.label': 'Runs on EDGE ({{runtime}})',
        'process-edge.label': 'Runs on EDGE',
        'process-traced.label': 'Known from the trace; not running in this client',
        'process-lost.label': 'Lost: no end was recorded',
      },
    },
  },
] as const satisfies Theme.Resource[];
