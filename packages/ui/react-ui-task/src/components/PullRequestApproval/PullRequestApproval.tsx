//
// Copyright 2026 DXOS.org
//

import React from 'react';

import * as Icon from '@dxos/react-ui/Icon';
import * as Tag from '@dxos/react-ui/Tag';
import * as Tooltip from '@dxos/react-ui/Tooltip';
import { PullRequest } from '@dxos/types';
import { mx } from '@dxos/ui-theme';

import { APPROVAL_GLYPH } from '../../util/pull-request-icons.ts';

export type PullRequestApprovalProps = {
  /** From `PullRequest.getApproval`; nothing renders without one. */
  approval?: PullRequest.Approval;
  /** Shows the glyph alone, for a pill or a row with no room for the words. */
  iconOnly?: boolean;
  /** Sizes the tag to the text around it, for a row of `dx-tag-inline` tags. */
  inline?: boolean;
};

/**
 * Whether people approved a pull request, asked for changes, or approved commits that newer ones came or
 * may have come after. Hovering, or a screen reader, says who and when. It sits beside the state and the checks, which
 * it does not stand for: an approved pull request may be closed or failing.
 */
export const PullRequestApproval = ({ approval, iconOnly, inline }: PullRequestApprovalProps) => {
  if (!approval) {
    return null;
  }

  const { icon, classNames, hue } = APPROVAL_GLYPH[approval.state];
  const description = PullRequest.describeApproval(approval);
  const marker = { 'role': 'img', 'aria-label': description, 'data-testid': 'pull-request.approval' };
  return (
    <Tooltip.Trigger asChild content={description}>
      {iconOnly ? (
        <span {...marker} data-approval={approval.state} className='inline-flex shrink-0'>
          <Icon.Icon icon={icon} size='sm' classNames={classNames} />
        </span>
      ) : (
        <Tag.Tag
          {...marker}
          data-approval={approval.state}
          hue={hue}
          classNames={mx('shrink-0 gap-1', inline && 'dx-tag-inline')}
        >
          <Icon.Icon icon={icon} size={inline ? 'xs' : 'sm'} />
          {PullRequest.approvalLabel(approval)}
        </Tag.Tag>
      )}
    </Tooltip.Trigger>
  );
};

PullRequestApproval.displayName = 'PullRequestApproval';
