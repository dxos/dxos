//
// Copyright 2025 DXOS.org
//

import * as Effect from 'effect/Effect';

import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';

import { StorybookCapabilities } from '#types';

import { updateState } from './update-state.ts';

const handler: Operation.WithHandler<typeof LayoutOperation.UpdatePopover> = LayoutOperation.UpdatePopover.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* (input) {
      const { subject, state, side, kind, props } = input;
      yield* updateState(() => {
        // The popover animates out, so a close keeps what it shows and where.
        if (!(state ?? Boolean(subject))) {
          return { popoverOpen: false };
        }
        const base: Partial<StorybookCapabilities.LayoutStateProps> = {
          popoverKind: kind ?? 'base',
          popoverTitle: kind === 'card' ? input.title : undefined,
          popoverContent:
            typeof subject === 'string' ? { component: subject, props } : subject ? { subject } : undefined,
          popoverOpen: true,
          popoverSide: side,
        };
        if ('variant' in input && input.variant === 'virtual') {
          return { ...base, popoverVariant: 'virtual', popoverAnchor: input.anchor };
        } else if ('anchorId' in input) {
          return { ...base, popoverVariant: 'react', popoverAnchorId: input.anchorId };
        }
        return base;
      });
    }),
  ),
);

export default handler;
