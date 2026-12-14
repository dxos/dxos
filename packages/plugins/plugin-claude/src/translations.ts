//
// Copyright 2026 DXOS.org
//

import { Type } from '@dxos/echo';
import type * as Theme from '@dxos/react-ui/Theme';

import { ClaudeAgentSession, ClaudeManagedAgent } from '#types';

import { ClaudeNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [Type.getTypename(ClaudeManagedAgent.ClaudeManagedAgent)]: {
        'typename.label': 'Claude Agent',
        'typename.label_zero': 'Claude Agents',
        'typename.label_one': 'Claude Agent',
        'typename.label_other': 'Claude Agents',
        'object-name.placeholder': 'New Claude agent',
        'add-object.label': 'Add Claude agent',
        'rename-object.label': 'Rename Claude agent',
        'delete-object.label': 'Delete Claude agent',
      },
      [Type.getTypename(ClaudeAgentSession.ClaudeAgentSession)]: {
        'typename.label': 'Agent Session',
        'typename.label_zero': 'Agent Sessions',
        'typename.label_one': 'Agent Session',
        'typename.label_other': 'Agent Sessions',
        'object-name.placeholder': 'New agent session',
        'rename-object.label': 'Rename session',
        'delete-object.label': 'Delete session',
      },
      [ClaudeNamespace.key]: {
        'plugin.name': 'Claude',
        'software-config.label': 'Software',
        'plan-usage.label': 'Plan usage',
        'plan-usage-refresh.label': 'Refresh plan usage',
        'plan-usage-loading.label': 'Loading plan usage…',
        'plan-usage-unavailable.label': 'Plan usage is unavailable.',
        'plan-usage-empty.label': 'This plan reports no usage limits.',
        'plan-usage-scope.label': 'Plan usage needs a full Claude login; a `claude setup-token` token cannot read it.',
        'plan-usage-session.label': 'Current session',
        'plan-usage-week.label': 'Current week (all models)',
        'plan-usage-week-opus.label': 'Current week (Opus)',
        'plan-usage-week-sonnet.label': 'Current week (Sonnet)',
        'plan-usage-used.label': '{{percent}}% used',
        'plan-usage-used-resets.label': '{{percent}}% used · resets {{resetsAt}}',
      },
    },
  },
] as const satisfies Theme.Resource[];
