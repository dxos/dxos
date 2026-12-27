//
// Copyright 2024 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import * as Atom from 'effect/reactivity/Atom';
import React, {
  type CSSProperties,
  type MouseEvent,
  type PropsWithChildren,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Attention } from '@dxos/react-ui-attention';
import * as Button from '@dxos/react-ui/Button';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Layout from '@dxos/react-ui/Layout';
import * as Main from '@dxos/react-ui/Main';
import * as Panel from '@dxos/react-ui/Panel';
import * as Tabs from '@dxos/react-ui/Tabs';
import * as Theme from '@dxos/react-ui/Theme';
import * as Toolbar from '@dxos/react-ui/Toolbar';
import { iconSize, mx } from '@dxos/ui-theme';

import { PlankLoading } from '#components';
import { type DeckCompanion, useDeckCompanions, useDeckState, useTopbar } from '#hooks';

import { DeckNamespace } from '../../namespace.ts';
import { isDeckCompanionMounted } from '../../util/index.ts';
import { PlankErrorFallback } from '../Deck/PlankFallback.tsx';
import { ToggleComplementarySidebarButton } from './SidebarButton.tsx';

const label = ['complementary-sidebar.title', { ns: DeckNamespace.key }] satisfies Theme.Label;

export type ComplementarySidebarProps = {
  current?: string;
};

export const ComplementarySidebar = ({ current }: ComplementarySidebarProps) => {
  const { invokePromise } = Hooks.useOperationInvoker();
  const { t } = UiHooks.useTranslation(DeckNamespace.key);
  const { state, updateState } = useDeckState();
  const topbar = useTopbar(!!state.fullscreen);

  const companions = useDeckCompanions();
  const activeCompanion = companions.find((companion) => Attention.getLinkedVariant(companion.id) === current);
  const activeId = activeCompanion && Attention.getLinkedVariant(activeCompanion.id);
  const [selectedVariant, setSelectedVariant] = useState(activeId);

  useEffect(() => {
    setSelectedVariant(activeId);
  }, [activeId]);

  const handleTabClick = useCallback(
    (event: MouseEvent) => {
      const nextValue = event.currentTarget.getAttribute('data-value') as string;
      if (nextValue === selectedVariant) {
        updateState((state) => ({
          ...state,
          complementarySidebarState: state.complementarySidebarState === 'expanded' ? 'collapsed' : 'expanded',
        }));
      } else {
        setSelectedVariant(nextValue);
        updateState((state) => ({ ...state, complementarySidebarState: 'expanded' }));
        void invokePromise(LayoutOperation.UpdateComplementary, { subject: nextValue });
      }
    },
    [state.complementarySidebarState, selectedVariant, invokePromise, updateState],
  );

  const hasPersistedPanel = current !== undefined;
  useEffect(() => {
    if (!hasPersistedPanel) {
      void invokePromise(LayoutOperation.UpdateComplementary, { state: 'collapsed' });
    }
  }, [hasPersistedPanel, invokePromise]);

  // R0 follows the R1 panel beside it.
  const railLandmark = Main.useMainLandmark(2.5);

  return (
    <Main.ComplementarySidebar
      // The rail and the panel are focus areas of their own.
      landmark={false}
      label={label}
      classNames={[topbar && 'top-[calc(env(safe-area-inset-top)+var(--dx-rail-size))]']}
    >
      {/* R0 Tabs */}
      <Tabs.Root classNames='contents' orientation='vertical' value={selectedVariant} keepMounted>
        <div
          {...railLandmark}
          data-tauri-drag-region='deep'
          style={iconSize(5)}
          className={mx(
            'absolute z-5 inset-y-0 end-0 w-(--dx-r0-size)!',
            // Its bottom-end corner is the window's in a rounded macOS window (`data-window-corners`).
            '[html[data-window-corners="rounded"]_&]:rounded-ee-(--dx-window-radius)',
            'py-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] border-s border-separator-subtle',
            'grid grid-cols-1 grid-rows-[1fr_min-content] dx-r0-surface dx-contain-layout dx-app-drag',
          )}
        >
          <Tabs.List classNames='grid grid-cols-1 justify-items-center auto-rows-(--dx-rail-action) overflow-y-auto scrollbar-none gap-1 p-1'>
            {companions.map((companion) => (
              <ComplementarySidebarTrigger
                key={Attention.getLinkedVariant(companion.id)}
                companion={companion}
                variant={
                  selectedVariant === Attention.getLinkedVariant(companion.id)
                    ? state.complementarySidebarState === 'expanded'
                      ? 'primary'
                      : 'ghost'
                    : 'ghost'
                }
                onClick={handleTabClick}
              />
            ))}
          </Tabs.List>
          {/* Rows grow, since an item may show more than one control (a recording's timer sits under its button). */}
          <Layout.Grid
            cols={1}
            classNames='justify-items-center auto-rows-[minmax(var(--dx-rail-item),max-content)] py-0.5 gap-0.5 overflow-y-auto scrollbar-none'
            style={iconSize(4)}
          >
            <Surface.Surface type={AppSurface.StatusIndicator} />
          </Layout.Grid>
          <div className='hidden lg:grid grid-cols-1 justify-items-center auto-rows-(--dx-rail-action) p-1'>
            {/* Rail-action sized like the tab triggers above it, so the glyphs share one centre line. */}
            <ToggleComplementarySidebarButton classNames='w-(--dx-rail-action) h-(--dx-rail-action) min-h-0 px-0' />
          </div>
        </div>

        {/* R1 Content. */}
        {companions.map((companion) => (
          <ComplementarySidebarContent
            key={Attention.getLinkedVariant(companion.id)}
            value={Attention.getLinkedVariant(companion.id)}
            selected={selectedVariant === Attention.getLinkedVariant(companion.id)}
            inert={state.complementarySidebarState !== 'expanded'}
          >
            <ComplementarySidebarPanel
              companion={companion}
              mounted={isDeckCompanionMounted({
                mount: companion.properties.mount,
                variant: Attention.getLinkedVariant(companion.id),
                selectedVariant,
                sidebarState: state.fullscreen ? 'closed' : state.complementarySidebarState,
              })}
            />
          </ComplementarySidebarContent>
        ))}
      </Tabs.Root>
    </Main.ComplementarySidebar>
  );
};

type ComplementarySidebarTriggerProps = {
  companion: DeckCompanion;
  variant: 'primary' | 'ghost';
  onClick: (event: MouseEvent) => void;
};

const NO_BADGE = Atom.make<number | true | undefined>(undefined);

/** Largest count the rail pill spells out; anything above reads as `99+`. */
const MAX_BADGE = 99;

/** The rail tab's `data-badge`: the count's text, empty for a dot, unset for none. */
const getBadgeText = (badge: number | true | undefined): string | undefined =>
  badge === true
    ? ''
    : badge !== undefined && badge > 0
      ? badge > MAX_BADGE
        ? `${MAX_BADGE}+`
        : String(badge)
      : undefined;

/** An R0 tab; subscribes to its companion's badge here so a badge change re-renders only this tab. */
const ComplementarySidebarTrigger = ({ companion, variant, onClick }: ComplementarySidebarTriggerProps) => {
  const { t } = UiHooks.useTranslation(DeckNamespace.key);
  const value = Attention.getLinkedVariant(companion.id);
  const badge = getBadgeText(useAtomValue(companion.properties.badge ?? NO_BADGE));
  const badgeHue = companion.properties.badgeHue;
  const badgeStyle: (CSSProperties & Record<'--dx-badge-bg', string>) | undefined = badgeHue
    ? { '--dx-badge-bg': `var(--color-${badgeHue}-border)` }
    : undefined;

  return (
    <Tabs.Trigger
      value={value}
      classNames={[
        'w-(--dx-rail-action) h-(--dx-rail-action) min-h-0 px-0',
        // A pseudo-element rather than a child, since an icon-only button renders no children.
        badge !== undefined && 'relative after:absolute after:rounded-full',
        badge !== undefined && (badgeHue ? 'after:bg-(--dx-badge-bg)' : 'after:bg-accent-bg'),
        badge === ''
          ? 'after:top-1 after:end-1 after:size-2'
          : badge !== undefined &&
            'after:top-0 after:end-0 after:min-w-4 after:h-4 after:px-1 after:text-accent-fg after:text-[10px] after:leading-4 after:text-center after:content-[attr(data-badge)]',
      ]}
      label={Theme.toLocalizedString(companion.properties.label, t)}
      icon={companion.properties.icon}
      iconOnly
      tooltipSide='left'
      data-value={value}
      data-badge={badge}
      style={badgeStyle}
      {...(companion.properties.joyride && { 'data-joyride': companion.properties.joyride })}
      variant={variant}
      onClick={onClick}
    />
  );
};

type ComplementarySidebarPanelProps = {
  companion: DeckCompanion;
  mounted: boolean;
};

const ComplementarySidebarPanel = ({ companion, mounted }: ComplementarySidebarPanelProps) => {
  const { t } = UiHooks.useTranslation(DeckNamespace.key);
  const data = useMemo(() => ({ id: companion.id, subject: companion.data }), [companion.id, companion.data]);

  if (!mounted) {
    return null;
  }

  return (
    <Panel.Root>
      <Panel.Header>
        {/* The rail's height, like a plank's `Pane.Toolbar`, so the toolbars below line up across the deck. */}
        <Toolbar.Root size='lg' style={iconSize(5)} classNames='h-(--dx-rail-content) dx-header-surface'>
          <Button.Root
            classNames='w-(--dx-rail-action) h-(--dx-rail-action) min-h-0 px-0 ms-1'
            label={Theme.toLocalizedString(companion.properties.label, t)}
            icon={companion.properties.icon}
            iconOnly
            tooltipSide='left'
            data-value={Attention.getLinkedVariant(companion.id)}
            variant='default'
          />
          <div className='px-1'>{Theme.toLocalizedString(companion.properties.label, t)}</div>
        </Toolbar.Root>
      </Panel.Header>
      <Panel.Body classNames='dx-r1-surface'>
        <Surface.Surface
          type={AppSurface.deckCompanion(Attention.getLinkedVariant(companion.id))}
          data={data}
          fallback={PlankErrorFallback}
          placeholder={<PlankLoading />}
        />
      </Panel.Body>
    </Panel.Root>
  );
};

ComplementarySidebar.displayName = 'ComplementarySidebar';

type ComplementarySidebarContentProps = PropsWithChildren<{ value: string; selected: boolean; inert: boolean }>;

/** An R1 panel; the selected one is a focus area of the shell (the hidden ones stay mounted beneath it). */
const ComplementarySidebarContent = ({ value, selected, inert, children }: ComplementarySidebarContentProps) => {
  const landmark = Main.useMainLandmark(2);
  return (
    <Tabs.Content
      {...(selected && !inert && landmark)}
      value={value}
      classNames={[
        'absolute data-[state="inactive"]:-z-[1] overflow-hidden',
        'inset-y-0 start-0 w-full lg:w-(--dx-r1-size)',
      ]}
      {...(inert && { inert: true })}
    >
      {children}
    </Tabs.Content>
  );
};
