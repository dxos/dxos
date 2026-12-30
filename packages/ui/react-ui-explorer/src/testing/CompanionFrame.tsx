//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

/** The test id of the frame, by which a story measures what it holds. */
export const COMPANION_FRAME_TEST_ID = 'companion-frame';

/** A pane as narrow as a companion beside an article, so that a story shows what fits in one. */
export const CompanionFrame = ({ children }: PropsWithChildren) => (
  <div
    className='dx-base-surface flex h-full w-[24rem] shrink-0 flex-col overflow-hidden border-e border-separator'
    data-testid={COMPANION_FRAME_TEST_ID}
  >
    {children}
  </div>
);
