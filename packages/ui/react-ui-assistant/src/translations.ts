//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

export const translationKey = '@dxos/react-ui-assistant';

export const translations = [
  {
    'en-US': {
      [translationKey]: {
        'context.label': 'Context',
        'delivery-sent.label': 'Sent',
        'delivery-delivered.label': 'Delivered, not yet read',
        'delivery-read.label': 'Read',
        'delivery-failed.label': 'Not sent',
        'delivery-remove.label': 'Remove',
        'delivery-send-now.label': 'Send now',
        'copy.label': 'Copy',
        'lane.untitled': 'Thread',
        'lane.running': 'Working',
        'lane.waiting': 'Waiting',
        'lane.waiting-on': 'Waiting for',
        'lane.done': 'Done',
        'lane.failed': 'Failed',
        'just-now.label': 'just now',
        'origin-edge.label': 'EDGE',
        'origin-local.label': 'Local',
        'rewind.label': 'Rewind to this prompt',
        'execution-duration.label': 'exec {{duration}}',
        'model-duration.label': 'model {{duration}}',
        'fork.label': 'Fork the conversation here',
        'summary.label': 'Summary',
        'request.answered.label': 'Answered: {{option}}',
        'request.cancelled.label': 'No longer waiting',
        'stats.label': 'Stats',
        'tokens.label': '{{tokens}} tokens',
        'tool-call.label': 'Calling',
        'tool-input.label': 'Input',
        'tool-result.label': 'Result',
        'tool-error.label': 'Error',
        'tool-run.label_one': 'Ran {{count}} command',
        'tool-run.label_other': 'Ran {{count}} commands',
        'tool-run-suffix.label_one': 'Ran {{count}} command',
        'tool-run-suffix.label_other': 'Ran {{count}} commands',
        'tool-thinking.label': 'Thinking',
        'tool-background.label': 'Background result',
        'tool-denied.label_one': '{{count}} denied',
        'tool-denied.label_other': '{{count}} denied',
        'tool-failed.label_one': '{{count}} failed',
        'tool-failed.label_other': '{{count}} failed',
        'turn-begin.label': 'Turn begins',
        'turn-end.label': 'Turn ends',
        'turn-failed.label': 'Turn failed',
        'turn-requests.label_one': '{{count}} request',
        'turn-requests.label_other': '{{count}} requests',
        'turn-tokens.label': '{{input}} in, {{output}} out',
        'nav-first.label': 'First message',
        'nav-previous.label': 'Previous message',
        'nav-next.label': 'Next message',
        'nav-last.label': 'Last message',
        'scroll-to-bottom.label': 'Scroll to bottom',
      },
    },
  },
] as const satisfies Theme.Resource[];
