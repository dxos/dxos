//
// Copyright 2026 DXOS.org
//

import { CRM_SOURCE, DIRECTORY_SOURCE, GITHUB_SOURCE, LINEAR_SOURCE, SLACK_SOURCE } from './mounts.ts';

export type CredentialKind = 'api-key' | 'oauth-token' | 'service-account' | 'signing-secret' | 'password';

export type CredentialStatus = 'active' | 'expiring' | 'expired' | 'revoked';

/**
 * What is known of a secret the gateway holds. The secret itself has no field: it is in the gateway's vault alone, no
 * person or agent is ever handed it, and nothing here could be mistaken for one.
 */
export type Credential = {
  /** The name a mount binds it by. */
  id: string;
  label: string;
  kind: CredentialKind;
  /** The service it is for, by key source. */
  service: string;
  /** What the service lets its bearer do. */
  scopes: readonly string[];
  /** The person or group that answers for it, by actor or group id. */
  owner: string;
  created: string;
  rotated?: string;
  expires?: string;
  lastUsed?: string;
  status: CredentialStatus;
  /** A label to tell one credential from another, which is no part of the secret. */
  tail: string;
};

/** The day the fixture is read on, so that no status depends on the clock. */
export const TODAY = '2026-12-31';

export const CREDENTIALS: readonly Credential[] = [
  {
    id: 'github-app',
    label: 'GitHub App installation',
    kind: 'service-account',
    service: GITHUB_SOURCE,
    scopes: ['repo:read', 'pull_requests:write', 'issues:write', 'members:read'],
    owner: 'team:team_engineering',
    created: '2025-02-10',
    rotated: '2026-10-02',
    expires: '2027-10-02',
    lastUsed: '2026-12-31',
    status: 'active',
    tail: 'a1',
  },
  {
    id: 'github-webhook',
    label: 'GitHub webhook signing secret',
    kind: 'signing-secret',
    service: GITHUB_SOURCE,
    scopes: ['webhook:verify'],
    owner: 'team:team_engineering',
    created: '2025-02-10',
    lastUsed: '2026-12-30',
    status: 'active',
    tail: 'b2',
  },
  {
    id: 'slack-bot',
    label: 'Slack bot token',
    kind: 'oauth-token',
    service: SLACK_SOURCE,
    scopes: ['channels:history', 'channels:read', 'users:read'],
    owner: 'emp_astrid',
    created: '2025-06-18',
    rotated: '2026-07-14',
    expires: '2027-01-14',
    lastUsed: '2026-12-31',
    status: 'expiring',
    tail: 'c3',
  },
  {
    id: 'slack-legacy',
    label: 'Slack legacy token',
    kind: 'api-key',
    service: SLACK_SOURCE,
    scopes: ['channels:history'],
    owner: 'emp_astrid',
    created: '2023-01-09',
    lastUsed: '2025-06-18',
    status: 'revoked',
    tail: 'd4',
  },
  {
    id: 'linear-key',
    label: 'Linear API key',
    kind: 'api-key',
    service: LINEAR_SOURCE,
    scopes: ['read', 'issues:write'],
    owner: 'team:team_engineering',
    created: '2025-03-03',
    rotated: '2026-09-01',
    lastUsed: '2026-12-31',
    status: 'active',
    tail: 'e5',
  },
  {
    id: 'crm-oauth',
    label: 'CRM OAuth grant (access and refresh)',
    kind: 'oauth-token',
    service: CRM_SOURCE,
    scopes: ['deals:read', 'deals:write', 'notes:write', 'accounts:read'],
    owner: 'emp_dario',
    created: '2025-09-22',
    rotated: '2026-06-20',
    expires: '2026-12-20',
    lastUsed: '2026-12-20',
    status: 'expired',
    tail: 'f6',
  },
  {
    id: 'directory-db',
    label: 'Directory database password',
    kind: 'password',
    service: DIRECTORY_SOURCE,
    scopes: ['SELECT', 'UPDATE compensation'],
    owner: 'team:team_people',
    created: '2024-11-04',
    rotated: '2026-11-04',
    lastUsed: '2026-12-31',
    status: 'active',
    tail: 'g7',
  },
];

export const findCredential = (id: string): Credential | undefined =>
  CREDENTIALS.find((credential) => credential.id === id);
