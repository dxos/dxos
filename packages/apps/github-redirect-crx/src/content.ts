//
// Copyright 2026 DXOS.org
//

import { opensPullRequest, toComposerUrl } from './redirect.ts';
import { type Settings, getSettings, onSettingsChanged } from './settings.ts';

// Held here because a navigation can only be cancelled synchronously.
let settings: Settings | undefined;

const redirect = (url: string) => {
  if (settings) {
    window.location.replace(toComposerUrl(settings.composerUrl, url));
  }
};

void getSettings().then((initial) => {
  settings = initial;
  // A link on github.com opened in a new tab, which the page it was on does not see. The referrer is empty for a tab
  // opened from Composer, and another site's was already redirected.
  if (
    settings.enabled &&
    document.referrer.startsWith(`${window.location.origin}/`) &&
    opensPullRequest(document.referrer, window.location.href)
  ) {
    redirect(window.location.href);
  }
});
onSettingsChanged((next) => {
  settings = next;
});

// GitHub moves between its pages without loading them, which no network rule sees.
window.navigation.addEventListener('navigate', (event) => {
  const { url } = event.destination;
  const moves = event.navigationType === 'push' || event.navigationType === 'replace';
  if (settings?.enabled && moves && event.cancelable && opensPullRequest(window.location.href, url)) {
    event.preventDefault();
    window.location.assign(toComposerUrl(settings.composerUrl, url));
  }
});
