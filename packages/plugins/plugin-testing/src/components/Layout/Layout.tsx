//
// Copyright 2023 DXOS.org
//

import { useAtomValue } from '@effect/atom-react/Hooks';
import { RegistryContext } from '@effect/atom-react/RegistryContext';
import React, {
  type ComponentProps,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

import * as Hooks from '@dxos/app-framework/Hooks';
import * as Surface from '@dxos/app-framework/Surface';
import * as AppSurface from '@dxos/app-toolkit/AppSurface';
import type * as LayoutOperation from '@dxos/app-toolkit/LayoutOperation';
import { Dnd } from '@dxos/react-ui-dnd';
import * as AlertDialog from '@dxos/react-ui/AlertDialog';
import * as Card from '@dxos/react-ui/Card';
import * as Dialog from '@dxos/react-ui/Dialog';
import * as DragHandle from '@dxos/react-ui/DragHandle';
import * as UiHooks from '@dxos/react-ui/Hooks';
import * as Main from '@dxos/react-ui/Main';
import * as Popover from '@dxos/react-ui/Popover';
import * as ScrollArea from '@dxos/react-ui/ScrollArea';
import * as Theme from '@dxos/react-ui/Theme';
import * as Toast from '@dxos/react-ui/Toast';
import * as VirtualAnchor from '@dxos/react-ui/VirtualAnchor';
import { descriptionMessage, mx, popoverExitDuration } from '@dxos/ui-theme';

import { StorybookCapabilities } from '#types';

import { StorybookNamespace } from '../../namespace.ts';

const debounce_delay = 100;

/** A few frames past the exit, so the clear lands after the last frame it paints. */
const POPOVER_CLEAR_DELAY = popoverExitDuration + 50;

type FocusOutsideEvent = Parameters<NonNullable<ComponentProps<typeof Popover.Root>['onFocusOutside']>>[0];

const StoryToast = ({ toast, onDismiss }: { toast: LayoutOperation.Toast; onDismiss: (id: string) => void }) => {
  const { t } = UiHooks.useTranslation(StorybookNamespace.key);
  return (
    <Toast.Root
      data-testid={toast.id}
      defaultOpen
      duration={toast.duration}
      onOpenChange={(open) => {
        if (!open) {
          onDismiss(toast.id);
        }
      }}
    >
      <Toast.Header icon={toast.icon} closable={!!toast.closeLabel}>
        {toast.title && Theme.toLocalizedString(toast.title, t)}
      </Toast.Header>
      {toast.description && <Toast.Description>{Theme.toLocalizedString(toast.description, t)}</Toast.Description>}
      {toast.onAction && toast.actionAlt && toast.actionLabel && (
        <Toast.Footer>
          <Toast.ActionTrigger variant='primary' onClick={() => toast.onAction?.()}>
            {Theme.toLocalizedString(toast.actionLabel, t)}
          </Toast.ActionTrigger>
        </Toast.Footer>
      )}
    </Toast.Root>
  );
};

/**
 * The theme plugin's providers wrap `children` only, so the dialog and popover portals rendered beside
 * them bind the icon registry and the shared translations themselves; without them every icon is blank
 * and every string renders as its raw key.
 */
const PortalProviders = ({ children }: PropsWithChildren<{}>) => (
  <Theme.IconRegistryProvider>
    <Theme.TranslationsProvider>{children}</Theme.TranslationsProvider>
  </Theme.IconRegistryProvider>
);

export const Layout = ({ children }: PropsWithChildren<{}>) => {
  const { t } = UiHooks.useTranslation(StorybookNamespace.key);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const registry = useContext(RegistryContext);
  const stateAtom = Hooks.useCapability(StorybookCapabilities.LayoutState);
  const layout = useAtomValue(stateAtom);
  const [iter, setIter] = useState(0);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  const updateState = useCallback(
    (updates: Partial<StorybookCapabilities.LayoutStateProps>) => {
      const current = registry.get(stateAtom);
      registry.set(stateAtom, { ...current, ...updates });
    },
    [registry, stateAtom],
  );

  useEffect(() => {
    setOpen(false);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    trigger.current = layout.popoverAnchor ?? null;
    setIter((iter) => iter + 1);
    if (layout.popoverOpen) {
      debounceRef.current = setTimeout(() => setOpen(true), debounce_delay);
    }
  }, [layout.popoverAnchor, layout.popoverContent, layout.popoverOpen]);

  // Here rather than where it is closed, as there are two ways to, and opening another cancels it.
  useEffect(() => {
    if (layout.popoverOpen) {
      return;
    }
    const timeout = setTimeout(
      () =>
        updateState({
          popoverTitle: undefined,
          popoverContent: undefined,
          popoverSide: undefined,
          popoverAnchor: undefined,
          popoverAnchorId: undefined,
        }),
      POPOVER_CLEAR_DELAY,
    );
    return () => clearTimeout(timeout);
  }, [layout.popoverOpen, updateState]);

  const handleClose = useCallback(() => {
    setOpen(false);
    updateState({ popoverOpen: false });
  }, [updateState]);

  const handleFocusOutside = useCallback(
    (event: FocusOutsideEvent) => {
      // TODO(thure): CodeMirror should not focus itself when it updates.
      const target = event.detail.originalEvent.target;
      if (target instanceof HTMLElement && target.classList.contains('cm-content')) {
        event.preventDefault();
      } else {
        handleClose();
      }
    },
    [handleClose],
  );

  const handleDismissToast = useCallback(
    (id: string) => {
      updateState({ toasts: layout.toasts.filter((toast) => toast.id !== id) });
    },
    [updateState, layout.toasts],
  );

  const DialogRoot = layout.dialogType === 'alert' ? AlertDialog.Root : Dialog.Root;

  return (
    <Toast.Provider>
      {/* The plugin `ReactContext` capabilities — the theme plugin's `Tooltip.Provider` among them —
          wrap `children` only, so the dialog and popover portals rendered as its siblings below sit
          outside them. Any `IconButton` there renders a `Tooltip.Trigger`, which throws rather than
          degrades when it finds no provider, taking the whole surface down with it. */}
      <div className='fixed inset-0 flex overflow-hidden'>
        <Dnd.Root>
          <Popover.Root
            open={open}
            positioning={{
              ...VirtualAnchor.virtualAnchor(trigger),
              placement: layout.popoverSide,
              hideWhenDetached: true,
            }}
            autoFocus={false}
            onFocusOutside={handleFocusOutside}
            onPointerDownOutside={handleClose}
            onEscapeKeyDown={handleClose}
          >
            <Main.Root
              navigationSidebarState={layout.sidebarState}
              complementarySidebarState={layout.complementarySidebarState}
              onNavigationSidebarStateChange={(next) => updateState({ sidebarState: next })}
              onComplementarySidebarStateChange={(next) => updateState({ complementarySidebarState: next })}
            >
              {children}
            </Main.Root>

            <PortalProviders>
              <DialogRoot
                modal={layout.dialogBlockAlign !== 'end'}
                open={layout.dialogOpen}
                onOpenChange={({ open: nextOpen }) => updateState({ dialogOpen: nextOpen })}
              >
                {/* The dialog surface renders its own Content, which carries the placement and scrim. */}
                <Surface.Surface
                  type={AppSurface.Dialog}
                  data={layout.dialogContent}
                  limit={1}
                  fallback={ErrorFallback}
                  placeholder={<div />}
                />
              </DialogRoot>
            </PortalProviders>

            {/* Mirrors the deck's popover: a card is the unpadded content, sized by `dx-card-popover`, since a
                `Popover.Body` would seat it in its gutter grid and clip it to the popover's minimum width. */}
            <PortalProviders>
              <Popover.Content
                level={layout.popoverKind === 'card' ? 'raised' : 'popup'}
                classNames={layout.popoverKind === 'card' ? 'p-0 rounded-md' : undefined}
              >
                {layout.popoverKind === 'card' && (
                  <ScrollArea.Root
                    width='thin'
                    classNames='dx-card-popover dx-card-min-width overflow-hidden rounded-md'
                  >
                    <ScrollArea.Viewport>
                      {/* `border={false}`: the popover content already draws the surface and its border,
                          so a bordered card inside it reads as a second frame. */}
                      <Card.Root data-surface='raised' grid border={false} classNames='rounded-md'>
                        <Card.Header>
                          {/* Disabled drag handle keeps the toolbar slot layout consistent with regular cards. */}
                          <DragHandle.DragHandle />
                          {layout.popoverTitle ? (
                            <Card.Title>{Theme.toLocalizedString(layout.popoverTitle, t)}</Card.Title>
                          ) : (
                            <span />
                          )}
                          <Card.Action system='close' onClick={handleClose} />
                        </Card.Header>
                        {layout.popoverContent ? (
                          <Surface.Surface type={AppSurface.CardContent} data={layout.popoverContent} limit={1} />
                        ) : (
                          // Matches the deck's popover, which opens a card with no subject for a link that did not resolve.
                          <Card.Body classNames='min-h-8'>
                            <Card.Row>
                              <Card.Text variant='muted'>No preview available.</Card.Text>
                            </Card.Row>
                          </Card.Body>
                        )}
                      </Card.Root>
                    </ScrollArea.Viewport>
                  </ScrollArea.Root>
                )}
                {/* An open popover with no kind (allowed by a partial initial state) renders as the base popover. */}
                {(layout.popoverKind === undefined ||
                  layout.popoverKind === 'base' ||
                  layout.popoverKind === 'rename') && (
                  <Popover.Body>
                    <Surface.Surface type={AppSurface.Popover} data={layout.popoverContent} limit={1} />
                  </Popover.Body>
                )}
              </Popover.Content>
            </PortalProviders>
          </Popover.Root>
        </Dnd.Root>
        {layout.toasts.map((toast) => (
          <StoryToast key={toast.id} toast={toast} onDismiss={handleDismissToast} />
        ))}
        <Toast.Toaster />
      </div>
    </Toast.Provider>
  );
};

export const ErrorFallback = ({ error }: { error?: Error }) => {
  const { t } = UiHooks.useTranslation(StorybookNamespace.key);
  const errorString = error?.toString() ?? '';
  return (
    <div
      role='alert'
      data-testid='error-boundary-fallback'
      className={mx('overflow-auto p-8 dx-attention-surface grid place-items-center')}
    >
      <p className={mx(descriptionMessage, 'break-words rounded-md p-8', errorString.length < 256 && 'text-lg')}>
        {error ? errorString : t('error-fallback.message')}
      </p>
    </div>
  );
};
