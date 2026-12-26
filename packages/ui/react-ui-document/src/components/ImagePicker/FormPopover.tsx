//
// Copyright 2026 DXOS.org
//

import React, { type PropsWithChildren, useMemo } from 'react';

import * as Popover from '@dxos/react-ui/Popover';

export type FormPopoverProps = PropsWithChildren<{
  /** Viewport rect the popover opens at; closed without one. */
  anchor: DOMRect | undefined;
  onClose: () => void;
}>;

/** A popover for a form that edits the text at a point in an editor. */
export const FormPopover = ({ anchor, onClose, children }: FormPopoverProps) => {
  const positioning = useMemo(
    () => ({ placement: 'bottom-start' as const, getAnchorRect: () => anchor ?? null }),
    [anchor],
  );

  // Mounted while closed: a popover that mounts open does not move the focus into its content.
  return (
    <Popover.Root open={!!anchor} onOpenChange={({ open }) => !open && onClose()} positioning={positioning}>
      <Popover.Content classNames='dx-card-popover-width dx-density-md' arrow={false}>
        <Popover.Body>{children}</Popover.Body>
      </Popover.Content>
    </Popover.Root>
  );
};
