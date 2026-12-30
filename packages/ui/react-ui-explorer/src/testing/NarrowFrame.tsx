//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

/** The test id of the frame, by which a story measures what it holds. */
export const NARROW_FRAME_TEST_ID = 'narrow-frame';

/** A pane about as wide as one column, in the middle of the story, so that a story shows what fits in one. */
export const NarrowFrame = ({ children }: PropsWithChildren) => (
  <div
    className='dx-base-surface flex h-full mx-auto w-[24rem] shrink-0 flex-col overflow-hidden border-x border-separator'
    data-testid={NARROW_FRAME_TEST_ID}
  >
    {children}
  </div>
);
