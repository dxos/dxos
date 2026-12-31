//
// Copyright 2026 DXOS.org
//

import React, { type ComponentPropsWithoutRef, type ReactNode } from 'react';

import * as Layout from '@dxos/react-ui/Layout';
import type * as Util from '@dxos/react-ui/Util';

const ASIDE_WIDTH = '18rem' as const;

const COMPANION_WIDTH = '24rem' as const;

export type PlankLayoutProps = Util.ThemedClassName<
  Omit<ComponentPropsWithoutRef<'div'>, 'className'> & {
    /** Beside the article, at the start, as the app has a sidebar. */
    aside?: ReactNode;
    /** Beside the article, at the end, as the app shows the companions of a plank. */
    companion?: ReactNode;
    /** The article. */
    children: ReactNode;
  }
>;

/**
 * An article with the panes the app puts beside it, as a story shows them. Other attributes go to the element that
 * holds all three, so a story can make it the one that is attended.
 */
export const PlankLayout = ({ classNames, aside, companion, children, ...props }: PlankLayoutProps) => (
  <Layout.Grid
    {...props}
    cols={[...(aside ? [ASIDE_WIDTH] : []), 'fill' as const, ...(companion ? [COMPANION_WIDTH] : [])]}
    classNames={['size-full divide-x divide-separator', classNames]}
  >
    {aside}
    {children}
    {companion}
  </Layout.Grid>
);
