//
// Copyright 2026 DXOS.org
//

import { getSettings, parseComposerUrl, setSettings } from './settings.ts';

const enabled = document.querySelector<HTMLInputElement>('#enabled');
const composerUrl = document.querySelector<HTMLInputElement>('#composer-url');

if (enabled && composerUrl) {
  void getSettings().then((settings) => {
    enabled.checked = settings.enabled;
    composerUrl.value = settings.composerUrl;
  });

  enabled.addEventListener('change', () => void setSettings({ enabled: enabled.checked }));
  composerUrl.addEventListener('change', () => {
    const origin = parseComposerUrl(composerUrl.value);
    composerUrl.setCustomValidity(origin ? '' : 'Enter a web address, such as https://composer.space');
    if (composerUrl.reportValidity() && origin) {
      composerUrl.value = origin;
      void setSettings({ composerUrl: origin });
    }
  });
}
