//
// Copyright 2026 DXOS.org
//

import { type Extension } from '@codemirror/state';
import { createElement } from 'react';

import { pullRequestStateIcon } from '@dxos/react-ui-task';
import {
  type AnchorTarget,
  AnchorWidget,
  type LinkWidgetProps,
  type WidgetDef,
  linkWidgets,
  matchPattern,
} from '@dxos/ui-editor';

import { GITHUB_LINK, type GitHubLink, type PullRequestReference, parseGitHubLink } from '../github-link.ts';

export * from '../github-link.ts';

/** A link widget's props, with the URL's parts alongside it. */
export type GitHubLinkProps<TContext = any> = LinkWidgetProps<TContext> & GitHubLink;

/** The chip's leading icon for a pull request whose state is not known, which claims none. */
export const PULL_REQUEST_ICON = pullRequestStateIcon(undefined);

/** The chip icon for a GitHub URL: a pull request's; none for an issue or a repository. */
export const githubLinkIcon = (url: string): typeof PULL_REQUEST_ICON | undefined =>
  parseGitHubLink(url)?.kind === 'pull' ? PULL_REQUEST_ICON : undefined;

export type PullRequestLinkWatcher = (
  reference: PullRequestReference,
  onChange: (target: AnchorTarget) => void,
) => () => void;

export type GitHubLinksOptions = {
  /** Overrides the default chip's preview trigger. */
  trigger?: 'hover' | 'click';
  /** Follows a pull request's state and approval so its chip tracks them. */
  watchPullRequest?: PullRequestLinkWatcher;
  /** The inline widget for `[label](https://github.com/…/pull/123)`; the anchor chip by default. */
  link?: WidgetDef<GitHubLinkProps>;
};

/**
 * GitHub pull request and issue links as widgets: a `linkWidgets` matcher on the URL's shape rather
 * than its scheme, whose widget gets the parsed parts. The default anchor chip carries the URL to
 * the preview popover, where this plugin's link resolver answers with the pull request or issue.
 * Contributed through `MarkdownCapabilities.ExtensionProvider` rather than built into the editor.
 */
/**
 * What a chip says for a link the reader wrote as a bare URL: `#123`, or `owner/repo` for a
 * repository. The URL is its own text in that form, and a chip repeating it is longer than the text
 * it replaced — the read-only renderer makes the same substitution.
 */
const bareLabel = ({ number, owner, repo }: GitHubLink): string => (number ? `#${number}` : `${owner}/${repo}`);

export const githubLinks = ({
  trigger,
  watchPullRequest,
  link = {
    factory: (props) => {
      const label = props.label === props.url ? bareLabel(props) : props.label;
      if (props.kind === 'pull' && props.number !== undefined && watchPullRequest) {
        const reference: PullRequestReference = { owner: props.owner, repo: props.repo, number: props.number };
        return new AnchorWidget(label, props.url, trigger, undefined, undefined, (onChange) =>
          watchPullRequest(reference, onChange),
        );
      }
      return new AnchorWidget(
        label,
        props.url,
        trigger,
        undefined,
        props.kind === 'pull' ? PULL_REQUEST_ICON : undefined,
      );
    },
  },
}: GitHubLinksOptions = {}): Extension =>
  linkWidgets({
    match: matchPattern(GITHUB_LINK),
    link: withGitHubLink(link),
  });

/** The definition over link props, with the URL parsed into the parts the GitHub-side code reads. */
const withGitHubLink = (def: WidgetDef<GitHubLinkProps>): WidgetDef<LinkWidgetProps> => {
  const { factory, Component, estimatedHeight, ...rest } = def;
  const githubProps = (props: LinkWidgetProps): GitHubLinkProps | undefined => {
    const link = parseGitHubLink(props.url);
    return link && { ...props, ...link };
  };

  return {
    ...rest,
    ...(factory && {
      factory: (props) => {
        const parsed = githubProps(props);
        return parsed ? factory(parsed) : null;
      },
    }),
    ...(Component && {
      Component: (props) => {
        const parsed = githubProps(props);
        return parsed ? createElement(Component, parsed) : null;
      },
    }),
    ...(estimatedHeight && {
      estimatedHeight: (props) => {
        const parsed = githubProps(props);
        return parsed ? estimatedHeight(parsed) : 0;
      },
    }),
  };
};
