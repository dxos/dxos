//
// Copyright 2023 DXOS.org
//

import type * as Theme from '@dxos/react-ui/Theme';

import { DeckNamespace } from './namespace.ts';

export const translations = [
  {
    'en-US': {
      [DeckNamespace.key]: {
        'plugin.name': 'Deck',
        'main-header.label': 'Main header',
        'open-navigation-sidebar.label': 'Open sidebar',
        'collapse-navigation-sidebar.label': 'Close sidebar',
        'open-complementary-sidebar.label': 'Open context sidebar',
        'close-complementary-sidebar.label': 'Close context sidebar',
        'sidebar.title': 'Navigation sidebar',
        'complementary-sidebar.title': 'Context sidebar',
        'drawer.label': 'Drawer',
        'plugin-error.message': 'Content failed to render.',
        'content-fallback.message': 'Unsupported',
        'content-fallback.description':
          'No plugin had a response for the address you navigated to. Double-check the URL, and ensure you’ve enabled a plugin that supports the object.',
        'toggle-fullscreen.label': 'Toggle fullscreen',
        'undo-available.label': 'Click to undo previous action.',
        'undo-action.label': 'Undo',
        'undo-action.alt': 'Undo previous action',
        'undo-close.label': 'Dismiss',
        'error-fallback.message': 'Unable to open this object',
        'error-fallback.copy.label': 'Copy',
        'plank-heading-fallback.label': 'Untitled',
        'breadcrumbs.label': 'Navigation history',
        'pending.heading': 'Loading…',
        'insert-plank.label': 'Open',
        'resize.label': 'Drag to resize',
        'pin-start.label': 'Pin to the left sidebar',
        'pin-end.label': 'Pin to the right sidebar',
        'increment-start.label': 'Move to the left',
        'increment-end.label': 'Move to the right',
        'expand-plank.label': 'Expand plank',
        'collapse-plank.label': 'Collapse plank',
        'exit-fullscreen.label': 'Exit fullscreen',
        'show-fullscreen-plank.label': 'Fullscreen',
        'close.label': 'Close',
        'minify.label': 'Minify',
        'open-companion.label': 'Open companion side-by-side',
        'close-companion.label': 'Close companion',
        'close-current.label': 'Close current plank',
        'close-others.label': 'Close other planks',
        'close-all.label': 'Close all planks',
        'close-navigation-sidebar.button': 'Close',
        'companion-plank-heading-fallback.label': 'Related',
        'no-companions.message': 'Nothing related to this item.',
        'detail-companion.label': 'Detail',
        'popover-no-preview.message': 'No preview available.',
        'plugin-failure.title': 'A plugin failed to activate',
        'plugin-failure.description': 'See Plugin Registry for details.',
        'plugin-failure-action.label': 'Open Registry',
        'plugin-failure-action.alt': 'Open Plugin Registry',
        'module-import-failure.title': 'Part of the app failed to load',
        'module-import-failure.description': 'A newer version may be available. Reload to continue.',
        'module-import-failure-action.label': 'Reload',
        'module-import-failure-action.alt': 'Reload the app',
      },
    },
  },
] as const satisfies Theme.Resource[];
