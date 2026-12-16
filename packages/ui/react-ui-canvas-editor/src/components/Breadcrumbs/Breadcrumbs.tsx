//
// Copyright 2026 DXOS.org
//

import React, { Fragment, useEffect, useRef } from 'react';

import * as Button from '@dxos/react-ui/Button';
import { type ViewId } from '@dxos/scene';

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
  // A deep path overflows its bar, so the open scene, the last crumb, is scrolled into view as the path changes.
  useEffect(() => {
    navRef.current?.lastElementChild?.scrollIntoView({ block: 'nearest', inline: 'end', behavior: 'smooth' });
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
