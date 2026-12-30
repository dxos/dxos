//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import * as Tag from '@dxos/react-ui/Tag';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { PullRequest } from '@dxos/types';
import { mx } from '@dxos/ui-theme';

import { REVIEW_GLYPH } from '../../util/pull-request-icons.ts';

export type PullRequestApprovalProps = {
  /** The pull request's own state: without an approval, only an open one waits for a review. */
  state: PullRequest.State;
  /** From `PullRequest.getApproval`. */
  approval?: PullRequest.Approval;
  /** Shows the glyph alone, for a pill or a row with no room for the words. */
  iconOnly?: boolean;
  /** Sizes the tag to the text around it, for a row of `dx-tag-inline` tags. */
  inline?: boolean;
};

/**
 * Whether people approved a pull request, asked for changes, approved commits that newer ones came after, or
 * did not answer yet. Hovering, or a screen reader, says who and when. It sits beside the state and the checks, which
 * it does not stand for: an approved pull request may be closed or failing.
 */
export const PullRequestApproval = ({ state, approval, iconOnly, inline }: PullRequestApprovalProps) => {
  const review = PullRequest.getReviewMark(state, approval);
  const { icon, classNames, hue } = REVIEW_GLYPH[review.state];
  const marker = { 'role': 'img', 'aria-label': review.description, 'data-testid': 'pull-request.approval' };
  return (
    <Tooltip.Trigger asChild content={review.description}>
      {iconOnly ? (
        <span {...marker} data-approval={review.state} className='inline-flex shrink-0'>
          <Icon.Icon icon={icon} size='sm' classNames={classNames} />
        </span>
      ) : (
        <Tag.Tag
          {...marker}
          data-approval={review.state}
          hue={hue}
          classNames={mx('shrink-0 gap-1', inline && 'dx-tag-inline')}
        >
          <Icon.Icon icon={icon} size={inline ? 'xs' : 'sm'} />
          {review.label}
        </Tag.Tag>
      )}
    </Tooltip.Trigger>
  );
};

PullRequestApproval.displayName = 'PullRequestApproval';
