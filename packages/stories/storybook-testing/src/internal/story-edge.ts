//
// Copyright 2026 DXOS.org
//

import { EDGE_URLS } from '@dxos/config';

/**
 * The EDGE the live stories boot against, kept in `localStorage` so the toolbar's choice survives the reload that applies
 * it; every story package shares the one choice.
 */

export const EDGE_ENVIRONMENTS = ['local', 'dev', 'preview', 'production'] as const;

export type EdgeEnvironment = (typeof EDGE_ENVIRONMENTS)[number];

const EDGE_KEY = 'dxos.org/storybook/edge';

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/** Records a setting for the next boot; false when storage refused it, so a reload would not apply it. */
const write = (key: string, value: string): boolean => {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
};

const isEdgeEnvironment = (value: string | null): value is EdgeEnvironment =>
  EDGE_ENVIRONMENTS.some((environment) => environment === value);

/** The EDGE the next boot talks to; local (`pnpm stack start` in dxos/edge) unless chosen otherwise. */
export const getEdgeEnvironment = (): EdgeEnvironment => {
  const value = read(EDGE_KEY);
  return isEdgeEnvironment(value) ? value : 'local';
};

export const setEdgeEnvironment = (environment: EdgeEnvironment): boolean => write(EDGE_KEY, environment);

/**
 * Records `environment` unless one was already chosen, so a story that needs a reachable EDGE can default to it while
 * the toolbar still shows (and can change) the choice.
 */
export const defaultEdgeEnvironment = (environment: EdgeEnvironment): void => {
  if (!isEdgeEnvironment(read(EDGE_KEY))) {
    write(EDGE_KEY, environment);
  }
};

/**
 * The client's `runtime.services` for the chosen EDGE, read when called, so a story calls it at boot: every service sits
 * behind the one entrypoint, the AI service under `/ai`.
 */
export const edgeServices = (environment: EdgeEnvironment = getEdgeEnvironment()) => {
  const edge = EDGE_URLS[environment];
  return {
    edge: { url: edge },
    ai: { server: `${edge}/ai` },
    // TURN through EDGE, as the app has: peers on one machine behind its firewall cannot reach each other directly.
    iceProviders: [{ urls: `${edge}/ice` }],
  };
};
