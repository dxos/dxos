//
// Copyright 2026 DXOS.org
//

import { configure, getConfig } from 'storybook/test';

/** Whether `waitFor` (and so `findBy*`) is polling, which Testing Library marks on its config without typing it. */
const isPolling = (): boolean => {
  const config = getConfig();
  return '_disableExpensiveErrorDiagnostics' in config && config._disableExpensiveErrorDiagnostics === true;
};

/**
 * Stops a waiting story from printing the DOM on every poll. By default each miss prints the whole container for a
 * message nobody reads, on every interval and every DOM mutation, and takes over half of the page's one thread from the
 * app the story waits for. `waitFor` rebuilds the message once polling ends, so a timeout still shows the DOM.
 */
export const installElementError = (): void => {
  const { getElementError } = getConfig();
  configure({
    getElementError: (message, container) => {
      // Without a message it describes one matched element, which the "found multiple elements" message quotes.
      if (message === null || !isPolling()) {
        return getElementError(message, container);
      }

      const error = new Error(message);
      // `waitFor` restores the caller's stack on errors of this name.
      error.name = 'TestingLibraryElementError';
      return error;
    },
  });
};
