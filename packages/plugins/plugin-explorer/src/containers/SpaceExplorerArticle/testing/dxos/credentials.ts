//
// Copyright 2026 DXOS.org
//

import { type Credential } from '../credentials.ts';
import { SOURCES } from './snapshot.ts';

/** The credentials the snapshot is taken with, by name and scope: this file reads none of them. */
export const CREDENTIALS: readonly Credential[] = [
  {
    id: 'hub-key',
    label: 'Hub API key',
    kind: 'api-key',
    service: SOURCES.hub,
    scopes: ['accounts', 'waitlist', 'plans', 'codes'],
    owner: 'hub-admins',
    status: 'active',
  },
  {
    id: 'github-cli',
    label: 'GitHub CLI login',
    kind: 'oauth-token',
    service: SOURCES.github,
    scopes: ['repo', 'read:org', 'workflow', 'gist'],
    owner: 'core-team',
    status: 'active',
  },
  {
    id: 'linear-key',
    label: 'Linear API key',
    kind: 'api-key',
    service: SOURCES.linear,
    scopes: ['read'],
    owner: 'core-team',
    status: 'active',
  },
  {
    id: 'discord-bot',
    label: 'Discord bot token',
    kind: 'service-account',
    service: SOURCES.discord,
    scopes: ['View Channels', 'Read Message History'],
    owner: 'core-team',
    status: 'active',
  },
  {
    id: 'posthog-key',
    label: 'PostHog personal API key',
    kind: 'api-key',
    service: SOURCES.posthog,
    scopes: ['person:read', 'insight:read', 'dashboard:read', 'event_definition:read', 'query:read'],
    owner: 'core-team',
    status: 'active',
  },
];
