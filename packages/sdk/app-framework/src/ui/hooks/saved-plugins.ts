//
// Copyright 2026 DXOS.org
//

import { log } from '@dxos/log';

import { type Plugin } from '../../core/index.ts';

const ENABLED_KEY = 'org.dxos.app-framework.enabled';

const OFFERED_KEY = 'org.dxos.app-framework.offered-defaults';

/** What a profile keeps about its plugins between sessions. */
export type SavedPlugins = {
  /** The enabled plugins; empty until the user or the app first changes them. */
  enabled: readonly string[];
  /** Every default the profile has been offered, on or off now; undefined in a profile saved before this was kept. */
  offered: readonly string[] | undefined;
};

/** The keys saved under `key`; undefined when there are none, or when what is there is not a list of them. */
const readKeys = (key: string): string[] | undefined => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    return Array.isArray(value) && value.every((item) => typeof item === 'string') ? value : undefined;
  } catch (error) {
    log.warn('failed to read saved plugins', { key, error });
    return undefined;
  }
};

export const readSavedPlugins = (): SavedPlugins => ({
  enabled: readKeys(ENABLED_KEY) ?? [],
  offered: readKeys(OFFERED_KEY),
});

/** Whether the keys were saved: a full or blocked storage costs the change at the next start, never this one. */
const saveKeys = (key: string, keys: readonly string[]): boolean => {
  try {
    localStorage.setItem(key, JSON.stringify(keys));
    return true;
  } catch (error) {
    log.warn('failed to save plugins', { key, error });
    return false;
  }
};

/**
 * Saves what is given. The enabled plugins go first, and the offers only with them: a new default recorded as offered
 * but not saved as enabled would be off the next time.
 */
export const savePlugins = ({ enabled, offered }: Partial<SavedPlugins>) => {
  if (!enabled || saveKeys(ENABLED_KEY, enabled)) {
    offered && saveKeys(OFFERED_KEY, offered);
  }
};

export type ResolveSavedPluginsOptions = {
  saved: SavedPlugins;
  defaults: readonly string[];
  /** The defaults offered to a profile with no record of its offers; it is taken to have been offered the others. */
  recentDefaults?: readonly string[];
  plugins: readonly Plugin.Plugin[];
};

/**
 * The plugins to enable, and the defaults offered by doing so. A default is enabled once in a profile with a saved list:
 * after that the list alone says whether it is on. One that needs a plugin the user turned off stays off, since enabling
 * it would enable that plugin too.
 */
export const resolveSavedPlugins = ({
  saved,
  defaults,
  recentDefaults = [],
  plugins,
}: ResolveSavedPluginsOptions): { enabled: readonly string[]; offered: readonly string[] } => {
  const before = new Set(saved.offered ?? defaults.filter((key) => !recentDefaults.includes(key)));
  const offered = [...new Set([...before, ...defaults])];
  if (saved.enabled.length === 0) {
    return { enabled: defaults, offered };
  }

  const profiles = new Map(plugins.map(({ meta }) => [meta.profile.key, meta.profile]));
  const needsTurnedOff = (key: string, visited = new Set<string>()): boolean => {
    visited.add(key);
    return (profiles.get(key)?.dependsOn ?? []).some((dependency) => {
      const core = profiles.get(dependency)?.tags?.includes('system');
      const turnedOff = !core && before.has(dependency) && !saved.enabled.includes(dependency);
      return turnedOff || (!visited.has(dependency) && needsTurnedOff(dependency, visited));
    });
  };
  const added = defaults.filter((key) => !before.has(key) && !saved.enabled.includes(key) && !needsTurnedOff(key));
  return { enabled: added.length > 0 ? [...saved.enabled, ...added] : saved.enabled, offered };
};

export type ReadEnabledOptions = Omit<ResolveSavedPluginsOptions, 'saved'> & {
  cacheEnabled?: boolean;
  safeMode?: boolean;
};

/**
 * The non-core plugins an app starts with enabled, as `useApp` resolves them. Synchronous, so a host
 * can act on the set (e.g. start its plugin worker) before rendering.
 */
export const readEnabled = ({ cacheEnabled = false, safeMode = false, ...options }: ReadEnabledOptions): string[] => {
  if (safeMode) {
    return [];
  }
  return [
    ...(cacheEnabled ? resolveSavedPlugins({ saved: readSavedPlugins(), ...options }).enabled : options.defaults),
  ];
};
