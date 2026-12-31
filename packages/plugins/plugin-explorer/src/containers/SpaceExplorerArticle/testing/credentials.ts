//
// Copyright 2026 DXOS.org
//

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
  /** Absent where nobody noted it. */
  created?: string;
  rotated?: string;
  expires?: string;
  lastUsed?: string;
  status: CredentialStatus;
  /** A label to tell one credential from another, which is no part of the secret; absent where there is none. */
  tail?: string;
};
