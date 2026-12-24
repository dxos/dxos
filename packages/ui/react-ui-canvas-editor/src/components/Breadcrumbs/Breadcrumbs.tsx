//
// Copyright 2026 DXOS.org
//

import React, { Fragment, useEffect, useRef } from 'react';

import { SCENE_OVERLAY_ATTRIBUTE } from '@dxos/react-ui-canvas';
import * as Button from '@dxos/react-ui/Button';
import { type ViewId } from '@dxos/scene';

import { sidewaysScroller } from '../../util/index.ts';

export type BreadcrumbsProps = {
  path: ViewId[];
  nameOf: (id: ViewId) => string;
  /** Jump to the scene at `index` of the path (drill-out by several levels at once). */
  onSelect: (index: number) => void;
};

// TODO(burdon): Reconcile with react-ui.
export const Breadcrumbs = ({ path, nameOf, onSelect }: BreadcrumbsProps) => {
  const navRef = useRef<HTMLElement>(null);
  const last = path.at(-1);
  // A deep path overflows its bar, so the open scene, the last crumb, is scrolled into view as the path changes; only the
  // bar scrolls, as `scrollIntoView` would also scroll whatever the canvas sits in. A toolbar need not be in an overlay.
  useEffect(() => {
    const nav = navRef.current;
    const crumb = nav?.lastElementChild;
    const bar = nav?.closest(`[${SCENE_OVERLAY_ATTRIBUTE}]`) ?? nav?.closest('[role="toolbar"]');
    const scroller = nav && bar ? sidewaysScroller(nav, bar) : undefined;
    if (nav && crumb && scroller) {
      const left = crumb.getBoundingClientRect().right - scroller.getBoundingClientRect().right;
      // What the canvas sits in may be drawn scaled, which scroll offsets are not.
      const scale = nav.getBoundingClientRect().width / nav.offsetWidth || 1;
      scroller.scrollBy({ left: left / scale, behavior: 'smooth' });
    }
  }, [path.length, last]);
  return (
    <nav ref={navRef} className='flex items-center gap-1 text-sm font-mono'>
      {path.map((id, index) => (
        <Fragment key={`${index}:${id}`}>
          {index > 0 && <span className='text-fg-subtle'>›</span>}
          {/* The root is home whatever its scene is called, and stays enabled at the root, where it frames the view. */}
          {index === 0 ? (
            <Button.Root
              variant='ghost'
              size='sm'
              iconOnly
              icon='ph--house--regular'
              label={nameOf(id)}
              data-testid='breadcrumb-root'
              onClick={() => onSelect(index)}
            />
          ) : (
            <Button.Root variant='ghost' size='sm' disabled={index === path.length - 1} onClick={() => onSelect(index)}>
              {nameOf(id)}
            </Button.Root>
          )}
        </Fragment>
      ))}
    </nav>
  );
};
