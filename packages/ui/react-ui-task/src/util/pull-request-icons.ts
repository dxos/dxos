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

/** The approval's own glyph, shown beside the state's and never in its place. */
export const APPROVAL_GLYPH: Record<PullRequest.Approval['state'], GlyphStyle & { hue: 'green' | 'amber' | 'red' }> = {
  approved: { icon: 'ph--seal-check--fill', classNames: 'text-green-text', hue: 'green' },
  unconfirmed: { icon: 'ph--seal--regular', classNames: 'text-amber-text', hue: 'amber' },
  outdated: { icon: 'ph--seal-question--regular', classNames: 'text-amber-text', hue: 'amber' },
  changes_requested: { icon: 'ph--seal-warning--fill', classNames: 'text-red-text', hue: 'red' },
};

/** What an inline chip says of a pull request: its state's glyph, and its approval's after the label. */
export const describePullRequest = (
  pullRequest: Pick<PullRequest.PullRequest, 'state' | 'reviews' | 'headSha' | 'updatedAt'>,
): AnchorTarget => {
  const { icon, classNames } = pullRequestStateIcon(pullRequest.state);
  const approval = PullRequest.getApproval(pullRequest);
  return {
    icon,
    iconClassNames: classNames,
    iconLabel: STATE_LABEL[pullRequest.state],
    badge: approval
      ? {
          icon: APPROVAL_GLYPH[approval.state].icon,
          classNames: APPROVAL_GLYPH[approval.state].classNames,
          label: PullRequest.describeApproval(approval),
        }
      : null,
  };
};

const STATE_LABEL: Record<PullRequest.State, string> = {
  open: 'Open',
  draft: 'Draft',
  merged: 'Merged',
  closed: 'Closed',
};
