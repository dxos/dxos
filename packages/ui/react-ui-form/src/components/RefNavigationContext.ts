//
// Copyright 2026 DXOS.org
//

import { createContext, useContext } from 'react';

import { type Entity } from '@dxos/echo';

/** What the host app says about opening a reference's target; a form mounted without one offers no open button. */
export type RefNavigation = {
  /** Whether the app can open the entity as a place of its own, so a `DxAnchorActivate` with `navigate` lands. */
  canNavigate: (entity: Entity.Any) => boolean;
};

const RefNavigationContext = createContext<RefNavigation | undefined>(undefined);

/** Installed once by the host that handles `DxAnchorActivate` navigation, above every form. */
export const RefNavigationProvider = RefNavigationContext.Provider;

export const useRefNavigation = (): RefNavigation | undefined => useContext(RefNavigationContext);
