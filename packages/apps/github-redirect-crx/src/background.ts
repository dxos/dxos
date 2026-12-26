//
// Copyright 2026 DXOS.org
//

import browser from 'webextension-polyfill';

import { RULE_ID, createRule } from './redirect.ts';
import { type Settings, getSettings, onSettingsChanged } from './settings.ts';

const applySettings = ({ enabled, composerUrl }: Settings): Promise<void> =>
  browser.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [RULE_ID],
    addRules: enabled ? [createRule(composerUrl)] : [],
  });

// Dynamic rules persist across restarts, so they are written only when they may have changed.
browser.runtime.onInstalled.addListener(() => void getSettings().then(applySettings));
onSettingsChanged((settings) => void applySettings(settings));
