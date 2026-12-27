//
// Copyright 2026 DXOS.org
//

// @import-as-namespace

import { ark } from '@ark-ui/react/factory';
import { useMachine } from '@zag-js/react';
import React, { type AnchorHTMLAttributes, type HTMLAttributes, forwardRef, useContext, useId } from 'react';

import { recipes } from '../../recipes.ts';
import { type Size } from '../../sizes.ts';
import { composable, composableProps, slottable } from '../../util/slots.ts';
import * as ScrollArea from '../ScrollArea/ScrollArea.tsx';
import * as ToggleGroup from '../ToggleGroup/ToggleGroup.tsx';
import { ToolbarContext, useToolbarItem } from './toolbar-context.ts';
import * as toolbar from './toolbar-machine.ts';

//
// Root
//

type ToolbarRootProps = {
  size?: Size;
  orientation?: toolbar.Orientation;
  /** Draws a border around the toolbar on a surface of its own, for one that floats over content. */
  framed?: boolean;
  /** Arrow keys wrap from the last item to the first and back; on by default. */
  loop?: boolean;
  /** Disables every control in the toolbar. */
  disabled?: boolean;
  /**
   * Dims the controls without disabling them, for a toolbar whose host is not in play (an unattended plank): they stay
   * operable, so the first press both brings the host into play and acts.
   */
  inactive?: boolean;
};

/**
 * The toolbar element as a composable part, so the ScrollArea viewport slot merges onto it (a plain `ark.div` gets the
 * dev warning wrapper, which breaks the frame's child rules).
 */
const ToolbarElement = composable<HTMLDivElement, HTMLAttributes<HTMLDivElement> & { asChild?: boolean }>(
  (props, forwardedRef) => <ark.div {...composableProps(props)} ref={forwardedRef} />,
);

/**
 * `role=toolbar` with the roving focus that role promises (decision 9); items that overflow scroll along its axis in a
 * thin ScrollArea whose bar shows on hover, the toolbar itself being the viewport.
 */
const ToolbarRoot = slottable<HTMLDivElement, ToolbarRootProps>(
  (
    { children, asChild, size, orientation = 'horizontal', framed, loop = true, disabled, inactive, ...props },
    forwardedRef,
  ) => {
    const service = useMachine(toolbar.machine, { id: useId(), orientation, loop, disabled });
    const api = toolbar.connect(service);
    const { className, ...rest } = composableProps(props, { classNames: recipes.toolbar() });
    const rootProps = api.getRootProps();
    return (
      <ToolbarContext.Provider value={api}>
        <ScrollArea.Root size={size} width='thin' orientation={orientation} classNames={recipes.toolbarScroll()}>
          <ScrollArea.Viewport asChild>
            <ToolbarElement
              asChild={asChild}
              {...rest}
              {...rootProps}
              // A toolbar that is also a landmark (an app bar's `banner`) keeps the role it is given.
              role={rest.role ?? rootProps.role}
              data-size={size}
              data-framed={framed ? '' : undefined}
              data-inactive={inactive ? '' : undefined}
              classNames={className}
              ref={forwardedRef}
            >
              {children}
            </ToolbarElement>
          </ScrollArea.Viewport>
        </ScrollArea.Root>
      </ToolbarContext.Provider>
    );
  },
);

ToolbarRoot.displayName = 'Toolbar.Root';

//
// Gap
//

type ToolbarGapProps = {};

/**
 * Parts two groups of items: a rule from edge to edge across a `framed` toolbar, where it meets the frame, and a short
 * space in any other. Not an item, so roving focus skips it.
 */
const ToolbarGap = composable<HTMLDivElement, ToolbarGapProps>((props, forwardedRef) => {
  const api = useContext(ToolbarContext);
  const { className, ...rest } = composableProps(props, { classNames: recipes.toolbarGap() });
  return (
    <div
      {...rest}
      role='separator'
      // `separator` is horizontal by default, so only the vertical case spells out its orientation.
      aria-orientation={api?.orientation === 'vertical' ? undefined : 'vertical'}
      data-scope='toolbar'
      data-part='gap'
      className={className}
      ref={forwardedRef}
    />
  );
});

ToolbarGap.displayName = 'Toolbar.Gap';

//
// Spacer
//

type ToolbarSpacerProps = {};

/** Empty space that grows, pushing the items after it to the toolbar's end; not an item, so roving focus skips it. */
const ToolbarSpacer = composable<HTMLDivElement, ToolbarSpacerProps>((props, forwardedRef) => {
  const { className, ...rest } = composableProps(props, { classNames: recipes.toolbarSpacer() });
  return <div {...rest} role='none' data-scope='toolbar' data-part='spacer' className={className} ref={forwardedRef} />;
});

ToolbarSpacer.displayName = 'Toolbar.Spacer';

//
// Text
//

type ToolbarTextProps = {};

/** A run of text that takes the free space and truncates; not an item, so roving focus skips it. */
const ToolbarText = slottable<HTMLDivElement, ToolbarTextProps>(({ children, asChild, ...props }, forwardedRef) => {
  const { className, ...rest } = composableProps(props, { classNames: recipes.toolbarText() });
  return (
    <ark.div asChild={asChild} {...rest} data-scope='toolbar' data-part='text' className={className} ref={forwardedRef}>
      {children}
    </ark.div>
  );
});

ToolbarText.displayName = 'Toolbar.Text';

//
// Link
//

type ToolbarLinkProps = AnchorHTMLAttributes<HTMLAnchorElement>;

/** A link that is a toolbar item (roving focus); opens in a new tab by default, like the current `Link`. */
const ToolbarLink = composable<HTMLAnchorElement, ToolbarLinkProps>(
  ({ children, target = '_blank', rel = 'noreferrer', onFocus, onClick, ...props }, forwardedRef) => {
    const { disabled, ...toolbarItem } = useToolbarItem() ?? { disabled: undefined, onFocus: undefined };
    const { className, ...rest } = composableProps<HTMLAnchorElement>(props, { classNames: recipes.toolbarLink() });
    return (
      <a
        {...rest}
        {...toolbarItem}
        target={target}
        rel={rel}
        aria-disabled={disabled}
        onFocus={(event) => {
          onFocus?.(event);
          toolbarItem.onFocus?.();
        }}
        onClick={(event) => {
          if (disabled) {
            event.preventDefault();
            return;
          }
          onClick?.(event);
        }}
        data-scope='toolbar'
        data-part='link'
        className={className}
        ref={forwardedRef}
      >
        {children}
      </a>
    );
  },
);

ToolbarLink.displayName = 'Toolbar.Link';

//
// ToggleGroup
//

type ToolbarToggleGroupProps = ToggleGroup.RootProps;

/** A ToggleGroup whose items join the toolbar's roving focus, so the group adds no tab stop or arrow handling of its own. */
const ToolbarToggleGroup = forwardRef<HTMLDivElement, ToolbarToggleGroupProps>((props, forwardedRef) => (
  <ToggleGroup.Root {...props} rovingFocus={false} ref={forwardedRef} />
));

ToolbarToggleGroup.displayName = 'Toolbar.ToggleGroup';
export type {
  ToolbarGapProps as GapProps,
  ToolbarLinkProps as LinkProps,
  ToolbarRootProps as RootProps,
  ToolbarSpacerProps as SpacerProps,
  ToolbarTextProps as TextProps,
  ToolbarToggleGroupProps as ToggleGroupProps,
};

export {
  ToolbarGap as Gap,
  ToolbarLink as Link,
  ToolbarRoot as Root,
  ToolbarSpacer as Spacer,
  ToolbarText as Text,
  ToolbarToggleGroup as ToggleGroup,
};
export * from './toolbar-context.ts';
