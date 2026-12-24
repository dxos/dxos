//
// Copyright 2025 DXOS.org
//

import * as Duration from 'effect/Duration';
import * as Effect from 'effect/Effect';

import * as Capabilities from '@dxos/app-framework/Capabilities';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import * as Operation from '@dxos/compute/Operation';
import { popoverExitDuration } from '@dxos/ui-theme';

import { DeckCapabilities, type DeckSchema } from '#types';

const FRAME = 16;

/** A few frames past the exit, so the clear lands after the last frame it paints rather than in it. */
const CLEAR_AFTER = Duration.millis(popoverExitDuration + 3 * FRAME);

const CLOSED_POPOVER = {
  popoverTitle: undefined,
  popoverContentRef: undefined,
  popoverContent: null,
  popoverSide: undefined,
  popoverAnchor: undefined,
  popoverAnchorId: undefined,
} satisfies Partial<DeckSchema.EphemeralDeckState>;

/** Drop what the popover was showing, unless another has opened since and made the state its own. */
const clearWhenExited = (sequence: number | undefined) =>
  Capabilities.updateAtomValue(DeckCapabilities.EphemeralState, (state) =>
    state.popoverOpen || state.popoverSequence !== sequence ? state : { ...state, ...CLOSED_POPOVER },
  ).pipe(Effect.delay(CLEAR_AFTER));

const handler: Operation.WithHandler<typeof LayoutOperation.UpdatePopover> = LayoutOperation.UpdatePopover.pipe(
  Operation.withHandler(
    Effect.fnUntraced(function* (input) {
      if (input.state ?? Boolean(input.subject)) {
        yield* Capabilities.updateAtomValue(DeckCapabilities.EphemeralState, (state) => ({
          ...state,
          popoverOpen: true,
          popoverSequence: (state.popoverSequence ?? 0) + 1,
          popoverKind: input.kind ?? 'base',
          popoverTitle: input.kind === 'card' ? input.title : undefined,
          popoverContentRef: input.subjectRef,
          popoverContent:
            typeof input.subject === 'string'
              ? { component: input.subject, props: input.props }
              : input.subject
                ? { subject: input.subject }
                : null,
          popoverSide: input.side,
          // One or the other, so a popover opened while the last is leaving does not take its anchor.
          popoverAnchor: input.variant === 'virtual' ? input.anchor : undefined,
          popoverAnchorId: input.variant !== 'virtual' ? input.anchorId : undefined,
        }));
        return;
      }

      // The popover animates out, so what it shows and where must hold until it has gone.
      let sequence: number | undefined;
      yield* Capabilities.updateAtomValue(DeckCapabilities.EphemeralState, (state) => {
        sequence = state.popoverSequence;
        return { ...state, popoverOpen: false };
      });
      yield* Effect.forkDetach(clearWhenExited(sequence));
    }),
  ),
);

export default handler;
