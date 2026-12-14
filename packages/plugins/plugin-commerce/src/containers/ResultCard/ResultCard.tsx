//
// Copyright 2026 DXOS.org
//

import React, { type MouseEvent, useCallback } from 'react';

import { useObject } from '@dxos/echo-react';
import * as Card from '@dxos/react-ui/Card';
import * as Hooks from '@dxos/react-ui/Hooks';
import * as SystemButton from '@dxos/react-ui/SystemButton';
import * as Util from '@dxos/react-ui/Util';

import { CommerceNamespace } from '../../namespace.ts';
import { type Result } from '../../types/Result.ts';

export type ResultCardProps = {
  subject: Result;
  current?: boolean;
  /** Star state and toggle owned by the Search container (the immutable Result has no `starred`). */
  starred?: boolean;
  onToggleStar?: () => void;
};

/**
 * Presentational card for a search {@link Result}.
 *
 * Created with `composable()` so it carries the COMPOSABLE marker and can be the child of
 * `Focus.Item asChild` (a DXOS Slot that injects current/keyboard/click wiring + forwards ref).
 *
 * The star toggle is the header's leading square, beside the title's first line, and the price is the body.
 */
export const ResultCard = Util.composable<HTMLDivElement, ResultCardProps>(
  ({ subject, current, starred = false, onToggleStar, classNames, ...props }, forwardedRef) => {
    const { t } = Hooks.useTranslation(CommerceNamespace.key);
    // Subscribe so the card re-renders when the result (or its image) loads.
    const [result] = useObject(subject);
    const imageUrl = result.images?.[0];
    const price =
      result.price != null ? [result.currency, result.price.toLocaleString()].filter(Boolean).join(' ') : undefined;

    // Stop propagation so the star toggle doesn't trigger the tile's Focus.Item selection.
    const handleToggleStar = useCallback(
      (event: MouseEvent<HTMLButtonElement>) => {
        event.stopPropagation();
        onToggleStar?.();
      },
      [onToggleStar],
    );

    return (
      <Card.Root
        grid
        ref={forwardedRef}
        classNames={['dx-hover cursor-pointer', current && 'dx-current', classNames]}
        {...props}
      >
        {imageUrl && <Card.Poster alt={result.title ?? t('product.label')} src={imageUrl} fit='cover' />}
        <Card.Header>
          <SystemButton.Star variant='ghost' iconOnly pressed={starred} onClick={handleToggleStar} />
          <Card.Title lines={2}>{result.title}</Card.Title>
        </Card.Header>
        {price && (
          <Card.Body>
            <Card.Description>{price}</Card.Description>
          </Card.Body>
        )}
      </Card.Root>
    );
  },
);

ResultCard.displayName = 'ResultCard';
