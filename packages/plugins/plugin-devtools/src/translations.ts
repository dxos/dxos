//
// Copyright 2023 DXOS.org
//

import { translations as explorerTranslations } from '@dxos/react-ui-explorer/translations';
import { translations as introspectTranslations } from '@dxos/react-ui-introspect/translations';
import { translations as queryTranslations } from '@dxos/react-ui-query/translations';
import { translations as tableTranslations } from '@dxos/react-ui-table/translations';
import type * as Theme from '@dxos/react-ui/Theme';

import { DevtoolsNamespace } from './namespace.ts';

export const translations = [
  // The services article's ObjectNavigator view labels its columns from react-ui-explorer.
  ...explorerTranslations,
  ...introspectTranslations,
  // The panels' tables (credentials, feeds, …) read their column menus from react-ui-table.
  ...tableTranslations,
  // The objects panel filters with react-ui-query's editor.
  ...queryTranslations,
  {
    'en-US': {
      [DevtoolsNamespace.key]: {
        'plugin.name': 'Devtools',
        'open-devtools.label': 'Open DevTools',
        'devtools.label': 'DevTools',
        'devtools-overview.label': 'Stats',
        'devtools-services.label': 'Services',
        'services-count.label': '{{local}} local · {{remote}} remote',
        'services-view.label': 'View',
        'services-view-list.label': 'List',
        'services-view-graph.label': 'Dependency graph',
        'services-open-article.label': 'Open as article',
        'services-arrangement.label': 'Layout',
        'services-arrangement-semantic.label': 'Semantic',
        'services-arrangement-depth.label': 'Depth',
        'services-arrangement-crossings.label': 'Layered',
        'services-arrangement-rank.label': 'Ranked',
        'services-arrangement-force.label': 'Force',
        'services-arrangement-navigator.label': 'Explore',
        'services-explore-service.placeholder': 'Service',
        'services-explore-navigation.label': 'Navigation',
        'services-explore-center.label': 'Re-center on click',
        'services-explore-expand.label': 'Expand on click',
        'services-explore-layout.label': 'Layout',
        'services-explore-all.label': 'Show whole graph',
        'debug-app-graph.label': 'App Graph',
        'debug-tools-explorer.label': 'SDK Explorer',
        'cli.label': 'CLI',

        'reset-data.label': 'Reset data (ERASES ALL DATA)',
        'client.label': 'Client',
        'config.label': 'Config',
        'storage.label': 'Storage',
        'sqlite.label': 'SQLite',
        'logging.label': 'Logs',
        'diagnostics.label': 'Diagnostics',
        'tracing.label': 'Tracing',
        'halo.label': 'HALO',
        'identity.label': 'Identity',
        'devices.label': 'Devices',
        'keyring.label': 'Keyring',
        'credentials.label': 'Credentials',
        'echo.label': 'ECHO',
        'spaces.label': 'Spaces',
        'space.label': 'Space',
        'feeds.label': 'Feeds',
        'objects.label': 'Objects',
        'queries.label': 'Queries',
        'schema.label': 'Schema',
        'registry.label': 'Registry',
        'automerge.label': 'Automerge',
        'queues.label': 'Queues',
        'members.label': 'Members',
        'metadata.label': 'Metadata',
        'mesh.label': 'MESH',
        'signal.label': 'Signal',
        'swarm.label': 'Swarm',
        'network.label': 'Network',
        'agent.label': 'Agent',
        'sessions.label': 'Sessions',
        'no-active-space.message': 'Open a space to see it here',
        'dashboard.label': 'Dashboard',
        'search.label': 'Search',
        'edge.label': 'EDGE',
        'workflows.label': 'Workflows',
        'traces.label': 'Traces',
        'testing.label': 'Testing',
        // GitHub (deck-companion--github surface).
        'github-loading.message': 'Loading…',
        'github-unavailable.message': 'GitHub feed unavailable.',
        'recent-prs.label_one': '{{count}} recent PR',
        'recent-prs.label_other': '{{count}} recent PRs',
        'view-on-github.button': 'View on GitHub',
      },
    },
  },
] as const satisfies Theme.Resource[];
