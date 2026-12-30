//
// Copyright 2026 DXOS.org
//

import { PullRequest } from '@dxos/types';
import { type AnchorTarget } from '@dxos/ui-editor';

/** A glyph and the classes that colour it. */
export type GlyphStyle = { icon: string; classNames: string };

const STATE_GLYPH: Record<PullRequest.State, GlyphStyle> = {
  open: { icon: 'ph--git-pull-request--regular', classNames: 'text-green-text' },
  draft: { icon: 'ph--git-pull-request--regular', classNames: 'text-fg-muted' },
  merged: { icon: 'ph--git-merge--regular', classNames: 'text-purple-text' },
  closed: { icon: 'ph--x-circle--regular', classNames: 'text-red-text' },
};

/** Not the open one: a reader takes a green glyph for a pull request that still waits. */
const UNKNOWN_GLYPH: GlyphStyle = { icon: 'ph--git-pull-request--regular', classNames: 'text-fg-muted' };

/** The leading glyph of a pull request in chips, pills and card headers; a neutral one while its state is unknown. */
export const pullRequestStateIcon = (state: PullRequest.State | undefined): GlyphStyle =>
  state ? STATE_GLYPH[state] : UNKNOWN_GLYPH;

/** The review mark's own glyph, shown beside the state's and never in its place. */
export const REVIEW_GLYPH: Record<
  PullRequest.ReviewState,
  GlyphStyle & { hue: 'green' | 'amber' | 'red' | 'neutral' }
> = {
  approved: { icon: 'ph--seal-check--fill', classNames: 'text-green-text', hue: 'green' },
  outdated: { icon: 'ph--seal-question--regular', classNames: 'text-amber-text', hue: 'amber' },
  changes_requested: { icon: 'ph--seal-warning--fill', classNames: 'text-red-text', hue: 'red' },
  pending: { icon: 'ph--seal--regular', classNames: 'text-amber-text', hue: 'amber' },
  unreviewed: { icon: 'ph--seal--regular', classNames: 'text-fg-muted', hue: 'neutral' },
  unknown: { icon: 'ph--seal--regular', classNames: 'text-fg-muted', hue: 'neutral' },
};

/** What an inline chip says of a pull request: its state's glyph, and its review mark's after the label, so all chips are as wide. */
export const describePullRequest = (
  pullRequest: Pick<PullRequest.PullRequest, 'state' | 'reviews' | 'headSha'>,
): AnchorTarget => {
  const { icon, classNames } = pullRequestStateIcon(pullRequest.state);
  const review = PullRequest.getReviewMark({
    state: pullRequest.state,
    reviewed: pullRequest.reviews !== undefined,
    approval: PullRequest.getApproval(pullRequest),
  });
  return {
    icon,
    iconClassNames: classNames,
    iconLabel: STATE_LABEL[pullRequest.state],
    badge: {
      icon: REVIEW_GLYPH[review.state].icon,
      classNames: REVIEW_GLYPH[review.state].classNames,
      label: review.description,
    },
  };
};

/** What an inline chip says of a pull request nobody has read yet; as wide as one that has been. */
export const describeUnknownPullRequest = (): AnchorTarget => ({
  icon: UNKNOWN_GLYPH.icon,
  iconClassNames: UNKNOWN_GLYPH.classNames,
  badge: {
    icon: REVIEW_GLYPH.unknown.icon,
    classNames: REVIEW_GLYPH.unknown.classNames,
    label: 'Review unknown',
  },
});

const STATE_LABEL: Record<PullRequest.State, string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
};
