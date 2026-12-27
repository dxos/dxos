//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren } from 'react';

import * as Layout from '@dxos/react-ui/Layout';

export type CardGridProps = PropsWithChildren<{
  /** Names the list for a screen reader. */
  label: string;
}>;

/** A list of catalog cards in as many columns as fit, each card the height of the tallest in its row. */
export const CardGrid = ({ label, children }: CardGridProps) => (
  <Layout.Container
    layout='row'
    columns='repeat(auto-fill, minmax(18rem, 1fr))'
    gap='lg'
    align='stretch'
    role='list'
    aria-label={label}
  >
    {children}
  </Layout.Container>
);

CardGrid.displayName = 'CardGrid';
