//
// Copyright 2026 DXOS.org
//

import * as Effect from 'effect/Effect';
import * as Schema from 'effect/Schema';

import { proxyFetchLegacy } from '@dxos/edge-client';

import { ANTHROPIC_API_URL, REQUEST_TIMEOUT_MS } from '../constants.ts';
import { ClaudeAgentApiError } from '../errors.ts';

/** The beta that admits a Claude subscription's OAuth token on the `/api/oauth/*` routes. */
const OAUTH_BETA = 'oauth-2025-04-20';

const Window = Schema.Struct({
  /** Percent of the limit used, 0 to 100. */
  utilization: Schema.Number,
  resets_at: Schema.NullishOr(Schema.String),
});

/** The subscription's rate-limit windows; a window the plan does not have is absent or null. */
export const UsageResponse = Schema.Struct({
  five_hour: Schema.optional(Schema.NullOr(Window)),
  seven_day: Schema.optional(Schema.NullOr(Window)),
  seven_day_opus: Schema.optional(Schema.NullOr(Window)),
  seven_day_sonnet: Schema.optional(Schema.NullOr(Window)),
});
export interface UsageResponse extends Schema.Schema.Type<typeof UsageResponse> {}

export type Limit = {
  /** Key into the plugin's translations. */
  label: 'session' | 'week' | 'week-opus' | 'week-sonnet';
  /** Fraction of the limit used, 0 to 1. */
  used: number;
  resetsAt?: Date;
};

const LIMITS = [
  ['five_hour', 'session'],
  ['seven_day', 'week'],
  ['seven_day_opus', 'week-opus'],
  ['seven_day_sonnet', 'week-sonnet'],
] as const;

/** The windows the plan has, in the order Claude Code lists them. */
export const toLimits = (usage: UsageResponse): Limit[] =>
  LIMITS.flatMap(([key, label]) => {
    const window = usage[key];
    if (!window) {
      return [];
    }
    return [
      {
        label,
        used: Math.min(Math.max(window.utilization / 100, 0), 1),
        resetsAt: window.resets_at ? new Date(window.resets_at) : undefined,
      },
    ];
  });

/**
 * Reads a Claude subscription's plan usage with its OAuth token, through the edge CORS proxy, since
 * api.anthropic.com refuses browser origins.
 */
export const getUsage = (token: string): Effect.Effect<UsageResponse, ClaudeAgentApiError> =>
  Effect.tryPromise({
    try: async (signal): Promise<unknown> => {
      const response = await proxyFetchLegacy(new URL(`${ANTHROPIC_API_URL}/api/oauth/usage`), {
        headers: { 'authorization': `Bearer ${token}`, 'anthropic-beta': OAUTH_BETA },
        signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT_MS)]),
      });
      if (!response.ok) {
        throw new ClaudeAgentApiError(response.status, await response.text().catch(() => ''));
      }
      return await response.json();
    },
    catch: (error) => (error instanceof ClaudeAgentApiError ? error : new ClaudeAgentApiError(0, String(error))),
  }).pipe(
    Effect.flatMap((json) =>
      Schema.decodeUnknownEffect(UsageResponse)(json).pipe(
        Effect.mapError((error) => new ClaudeAgentApiError(0, `Unexpected response shape: ${error}`)),
      ),
    ),
  );
