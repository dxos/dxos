//
// Copyright 2026 DXOS.org
//

// Runs in a page that a runner serves. See ./pinned.vite.mjs.

/** Where the server answers with the commit it serves. */
export const COMMIT_PATH = '/@app-runner/commit';

/** The meta tag that names the commit a page was served from. */
export const COMMIT_META = 'app-runner-commit';

/** The served commit, or undefined while the server does not answer. */
export const servedCommit = async (url) => {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    return response.ok ? await response.text() : undefined;
  } catch {
    return undefined;
  }
};

/** Resolves once the server answers with another commit than `current`. */
export const commitChanged = async (url, current, interval = 1_000) => {
  for (;;) {
    const commit = await servedCommit(url);
    if (commit !== undefined && commit !== current) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
};

if (import.meta.hot) {
  // From the page itself: a request could fail, or reach the server only after a bump.
  const { content } = document.querySelector(`meta[name="${COMMIT_META}"]`);
  // Vite reloads the page after a lost connection as soon as the listeners of this event are done.
  import.meta.hot.on('vite:ws:disconnect', () => commitChanged(COMMIT_PATH, content));
}
