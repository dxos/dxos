//
// Copyright 2026 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

import { BrainNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [BrainNamespace.key]: {
        'plugin.name': 'Brain',
        'memory-section.label': 'Memory',
        'pipeline-companion.label': 'Pipeline',
        'facts-companion.label': 'Facts',
        'extract-chat.title': 'Extract facts from this chat',
        'extract-mailbox.title': 'Extract facts from this mailbox',
        'extract-on.title': 'Extracting facts',
        'extract-start.button': 'Start',
        'extract-stop.button': 'Stop',
        'extract-off.message': "Everyone in the space sees the facts. Each new message uses the space's AI budget.",
        'extract-on.message': 'New messages are read for facts.',
        'extract-failed.message': 'Could not change it: {{error}}',
        'pipeline-none.message': 'No pipeline run is recorded in this memory.',
        'pipeline-unrecorded.message': 'No run is recorded for this chat.',
        'pipeline-diagram.label': 'Pipeline',
        'pipeline-stats.label': 'Stats',
        'pipeline-entity.label': 'Name',
        'pipeline-entity-kind.label': 'Kind',
        'pipeline-entity-contact.label': 'Contact',
        'pipeline-entity-linked.label': 'Linked',
        'pipeline-entity-person.label': 'Person',
        'pipeline-entity-org.label': 'Organization',
        'pipeline-entity-place.label': 'Place',
        'pipeline-entity-event.label': 'Event',
        'pipeline-run.label': 'Run',
        'pipeline-time.label': 'Time',
        'pipeline-duration.label': 'Duration',
        'pipeline-messages.label': 'Messages',
        'pipeline-first.label': 'First message',
        'pipeline-last.label': 'Last message',
        'pipeline-facts.label': 'Facts',
        'pipeline-calls.label': 'Model calls',
        'pipeline-cost.label': 'Cost',
        'pipeline-stage.label': 'Stage',
        'pipeline-model.label': 'Model',
        'pipeline-channel.label': 'Channel',
        'pipeline-cursor.label': 'Cursor',
        'memory-statements.label': '{{total}} statements',
        'memory-import.button': 'Import TriG',
        'memory-export.button': 'Export TriG',
        'memory-imported.message': 'Imported {{total}} quads from {{name}}',
        'memory-import-failed.message': 'Import failed: {{error}}',
        'memory-export-failed.message': 'Export failed: {{error}}',
        'memory-clear.button': 'Clear',
        'cancel.label': 'Cancel',
        'memory-clear-dialog.title': 'Clear memory?',
        'memory-clear-dialog.description':
          "This removes all {{total}} statements from this space's memory. It cannot be undone.",
        'memory-cleared.message': 'Memory cleared',
        'memory-clear-failed.message': 'Clear failed: {{error}}',
        'memory-run.button': 'Run',
        'memory-no-queries.message': 'Queries run against this memory, by an agent or here, appear as they run.',
        'memory-live.label': 'Live query',
        'memory-query.label': 'Query',
        'memory-running.message': 'running…',
        'memory-query-failed.message': 'failed',
        'memory-rows.message': '{{total}} rows',
      },
    },
  },
] as const satisfies Theme.Resource[];
