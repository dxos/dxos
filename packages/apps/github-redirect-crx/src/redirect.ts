//
// Copyright 2026 DXOS.org
//

import { type DeclarativeNetRequest } from 'webextension-polyfill';

/** The query parameter Composer's GitHub plugin opens a pull request from (`PULL_REQUEST_URL_PARAM` there). */
const PARAM = 'githubPullRequest';

/**
 * A pull request's page or any page below it, and its fragment, which names the file. `/pull/1.diff` and
 * `/pull/new/branch` are not pull request pages. Also run by Chrome's rule engine, whose RE2 syntax has no lookahead.
 */
const PULL_REQUEST = '^https://github\\.com/([^/?#]+/[^/?#]+/pull/[0-9]+(?:/[^?#]*)?)(?:\\?[^#]*)?(#.*)?$';

export const RULE_ID = 1;

/** `owner/repo/pull/1` for any page of that pull request. */
const pullRequestOf = (url: string): string | undefined =>
  new RegExp(PULL_REQUEST).exec(url)?.[1].split('/').slice(0, 4).join('/').toLowerCase();

/** Whether going from one github.com page to another opens a pull request, rather than another page of the same one. */
export const opensPullRequest = (from: string, to: string): boolean => {
  const pullRequest = pullRequestOf(to);
  return pullRequest !== undefined && pullRequest !== pullRequestOf(from);
};

export const toComposerUrl = (composerUrl: string, pullRequestUrl: string): string => {
  const url = new URL(composerUrl);
  url.searchParams.set(PARAM, pullRequestUrl);
  return url.href;
};

/**
 * Redirects a pull request's page before it is requested. A rule cannot encode the link, so its fragment becomes the
 * Composer URL's own, where Composer looks for it. Links on github.com are the content script's, which knows the page they are on; links in
 * Composer are left alone, since they are its way back to GitHub.
 */
export const createRule = (composerUrl: string): DeclarativeNetRequest.Rule => {
  const { origin, hostname } = new URL(composerUrl);
  return {
    id: RULE_ID,
    condition: {
      regexFilter: PULL_REQUEST,
      resourceTypes: ['main_frame'],
      excludedInitiatorDomains: ['github.com', hostname],
    },
    action: {
      type: 'redirect',
      redirect: { regexSubstitution: `${origin}/?${PARAM}=https://github.com/\\1\\2` },
    },
  };
};
