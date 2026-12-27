//
// Copyright 2026 DXOS.org
//

import browser from 'webextension-polyfill';

export type Settings = {
  enabled: boolean;
  /** Origin of the Composer that opens pull requests. */
  composerUrl: string;
};

const DEFAULTS: Settings = { enabled: true, composerUrl: 'https://composer.space' };

/** The stored settings, with the default in place of each one that is missing or invalid. */
export const getSettings = async (): Promise<Settings> => {
  const { enabled, composerUrl } = await browser.storage.sync.get(DEFAULTS);
  return {
    enabled: typeof enabled === 'boolean' ? enabled : DEFAULTS.enabled,
    composerUrl: (typeof composerUrl === 'string' && parseComposerUrl(composerUrl)) || DEFAULTS.composerUrl,
  };
};

/** Stores the given settings and leaves the others as they are. */
export const setSettings = (settings: Partial<Settings>): Promise<void> => browser.storage.sync.set(settings);

/** Calls `listener` with all the settings whenever any of them changes. */
export const onSettingsChanged = (listener: (settings: Settings) => void): void =>
  browser.storage.sync.onChanged.addListener(() => void getSettings().then(listener));

/** The origin of a web address the user typed, or undefined if it is not one. */
export const parseComposerUrl = (value: string): string | undefined => {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  return url && ['http:', 'https:'].includes(url.protocol) ? url.origin : undefined;
};
