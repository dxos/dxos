//
// Copyright 2026 DXOS.org
//

import { ark } from '@ark-ui/react/factory';
import React, { type ComponentPropsWithRef, forwardRef } from 'react';

import * as AttentionSigil from '@dxos/app-toolkit/AttentionSigil';
import { Attention, useAttention } from '@dxos/react-ui-attention';
import * as Button from '@dxos/react-ui/Button';
import * as Layout from '@dxos/react-ui/Layout';
import * as Util from '@dxos/react-ui/Util';
import { iconSize, mx } from '@dxos/ui-theme';
import type { Merge } from '@dxos/util';

//
// Pane
//
// A presentational, radix-style component for a single deck pane: a toolbar rail above a content body.
// A plank always has a toolbar, so it implements that layout directly rather than wrapping the
// generalized `Panel`. A companion pane is just a Pane whose toolbar holds `Pane.Tabs` instead of a
// sigil/title. Intentionally free of app-framework concepts (capabilities, operations, Surface) —
// containers compose the sigil, controls, tabs and content surface into the slots.
//

//
// Root
//

// Root accepts arbitrary div attributes (the container wires tabIndex, data-* and key handlers), so it
// is a plain forwarding div rather than the narrowly-typed `slottable` used by the toolbar/content slots.
type PaneRootProps = Util.ThemedClassName<ComponentPropsWithRef<'div'>>;

const PaneRoot = forwardRef<HTMLDivElement, PaneRootProps>(({ children, ...props }, forwardedRef) => (
  <Layout.Flex
    column
    {...Util.composableProps(props, {
      role: 'article',
      // No `dx-density-*` here: the class sets `--dx-control` for the whole subtree, so a pane-wide
      // `lg` reached the content body and rendered form labels and inputs at 40px. The toolbar gets
      // `lg` from its own size scope (see `Pane.Toolbar`); the body keeps the `md` default. Its focus ring is the
      // shell's landmark ring (the plank and companion are `useMainLandmark` areas).
      classNames: 'dx-expand dx-attention-surface relative',
    })}
    ref={forwardedRef}
  >
    {children}
  </Layout.Flex>
));

PaneRoot.displayName = 'Pane.Root';

//
// Toolbar
//

type PaneToolbarProps = {
  /** A palette hue the heading washes in, with a one-pixel underline, e.g. while the session is in a follow. */
  accent?: string;
};

const PaneToolbar = Util.slottable<HTMLDivElement, PaneToolbarProps>(
  ({ children, asChild, accent, ...props }, forwardedRef) => {
    return (
      <ark.div
        asChild={asChild}
        data-tauri-drag-region='deep'
        {...Util.composableProps(props, {
          style: {
            ...iconSize(5),
            // A wash over the header surface rather than in place of it, so the heading stays readable.
            ...(accent && {
              backgroundImage: `linear-gradient(${getAccentWash(accent)}, ${getAccentWash(accent)})`,
              boxShadow: `inset 0 -1px 0 var(--color-${accent}-border)`,
            }),
          },
          // `dx-scope` with `data-size`: the toolbar's controls take the large size, whatever the pane's.
          classNames: 'dx-scope flex items-center gap-1 px-1 shrink-0 h-(--dx-rail-content) dx-header-surface',
        })}
        data-size='lg'
        {...(accent && { 'data-accent': accent })}
        ref={forwardedRef}
      >
        {children}
      </ark.div>
    );
  },
);

PaneToolbar.displayName = 'Pane.Toolbar';

const getAccentWash = (accent: string) => `color-mix(in oklab, var(--color-${accent}-border) 18%, transparent)`;

//
// Content
//

const PaneContent = Util.slottable<HTMLDivElement>(({ children, asChild, ...props }, forwardedRef) => {
  return (
    <ark.div asChild={asChild} {...Util.composableProps(props, { classNames: 'dx-grow' })} ref={forwardedRef}>
      {children}
    </ark.div>
  );
});

PaneContent.displayName = 'Pane.Content';

//
// Title
//

type PaneTitleProps = Util.ThemedClassName<ComponentPropsWithRef<'h1'>> &
  Attention.AttendableId &
  Attention.Related & {
    /** Set by a slotting parent (`asChild`), whose classes the title keeps alongside its own. */
    className?: string;
  };

/** Attention-aware plank title; colors to the accent when the plank (or a related companion) is attended. */
const PaneTitle = forwardRef<HTMLHeadingElement, PaneTitleProps>(
  ({ attendableId, related, classNames, className, ...props }, forwardedRef) => {
    const { hasAttention, isAncestor, isRelated } = useAttention(attendableId);
    return (
      <h1
        {...props}
        data-attention={((related && isRelated) || hasAttention || isAncestor).toString()}
        // `className` is what a slotting parent (e.g. `Breadcrumb.Current asChild`) passes down; kept, not replaced.
        className={mx(
          'px-1 min-w-0 w-0 grow truncate font-medium text-fg data-[attention=true]:text-accent-text self-center',
          className,
          classNames,
        )}
        ref={forwardedRef}
      />
    );
  },
);

PaneTitle.displayName = 'Pane.Title';

//
// Tabs
//

export type PaneTab = {
  id: string;
  icon: string;
  /** Already-localized label. */
  label: string;
  testId?: string;
};

type PaneTabsProps = Merge<
  Util.ThemedClassName<{
    tabs: ReadonlyArray<PaneTab>;
    value?: string;
    onValueChange?: (id: string) => void;
    /** Collapse inactive tabs to icon-only once the tab count exceeds this. */
    maxTabs?: number;
    /**
     * The id of the panel the tabs switch: each tab gets the DOM id `paneTabId(panelId, tab)` and `aria-controls` it,
     * so the panel can take `role='tabpanel'` and `aria-labelledby` the selected tab.
     */
    panelId?: string;
  }>,
  Attention.AttendableId,
  Attention.Related
>;

/** Full-height tab strip for a companion plank's toolbar; selects among available companions. */
const PaneTabs = forwardRef<HTMLDivElement, PaneTabsProps>(
  ({ tabs, value, onValueChange, maxTabs = 5, panelId, attendableId, related, classNames }, forwardedRef) => {
    // The active tab only reads as primary when the plank (shared with its companion) is attended.
    const { hasAttention, isAncestor, isRelated } = useAttention(attendableId);
    const attended = (related && isRelated) || hasAttention || isAncestor;
    return (
      <Layout.Flex
        role='tablist'
        align='center'
        gap='xs'
        // Past the header's 4px padding, the first tab's visible edge lands 8px in once its cell inset is counted.
        classNames={[
          'flex-1 overflow-x-auto scrollbar-none ms-[calc(var(--spacing-trim-xs)-var(--dx-control-inset))]',
          classNames,
        ]}
        ref={forwardedRef}
      >
        {tabs.map(({ id, icon, label, testId }) => (
          <Button.Root
            key={id}
            role='tab'
            id={panelId ? paneTabId(panelId, id) : undefined}
            aria-controls={panelId}
            aria-selected={value === id}
            tabIndex={value === id ? 0 : -1}
            data-id={id}
            data-testid={testId}
            icon={icon}
            iconOnly={tabs.length > maxTabs && value !== id}
            label={label}
            variant={value === id && attended ? 'primary' : 'ghost'}
            onClick={() => onValueChange?.(id)}
          />
        ))}
      </Layout.Flex>
    );
  },
);

PaneTabs.displayName = 'Pane.Tabs';

/** The DOM id `Pane.Tabs` gives a tab when it has a `panelId`, for the panel's `aria-labelledby`. */
export const paneTabId = (panelId: string, tab: string) => `${panelId}-tab-${tab}`;

//
// Pane
//

export const Pane = {
  Root: PaneRoot,
  Toolbar: PaneToolbar,
  Sigil: AttentionSigil.Button,
  Title: PaneTitle,
  Tabs: PaneTabs,
  Content: PaneContent,
};

export { PaneContent, PaneRoot, PaneTabs, PaneTitle, PaneToolbar };

export type { PaneRootProps, PaneTabsProps, PaneTitleProps };
